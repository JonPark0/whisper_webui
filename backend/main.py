from fastapi import FastAPI, UploadFile, File, Depends, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.orm import Session
from pathlib import Path
import shutil
import subprocess
import json
import logging
import uuid
import mimetypes
import re
import unicodedata
from datetime import datetime
from typing import List

from sqlalchemy import func

from config import settings
from database import get_db, Job, JobStatus, JobType
from schemas import (
    TranscribeRequest,
    EnhanceRequest,
    JobResponse,
    JobListResponse,
    StatsResponse,
    UploadResponse
)
from celery_tasks import transcribe_audio_task, enhance_transcript_task

# Configure logging
logging.basicConfig(
    level=getattr(logging, settings.log_level.upper()),
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

GEMINI_NOT_CONFIGURED = "Gemini clean-up is not configured: set GEMINI_API_KEY in .env and restart."

app = FastAPI(title="Whisper WebUI API", version="1.0.0")

# CORS middleware - only allow specific origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount static files for uploaded audio
app.mount("/api/uploads", StaticFiles(directory=str(settings.upload_dir)), name="uploads")


# Filesystems cap a name at 255 bytes (a Hangul syllable takes 3). Leave room for
# the suffixes added later: "_<8 hex>", "_<job id>" and "_enhanced.md".
MAX_STEM_BYTES = 200


def sanitize_filename(filename: str) -> str:
    """
    Sanitize filename to prevent path traversal attacks

    Removes path separators and potentially dangerous characters
    """
    # Get just the filename without any path components
    filename = Path(filename).name

    # macOS sends Hangul decomposed into jamo (NFD); store composed syllables
    filename = unicodedata.normalize("NFC", filename)

    # Keep letters and digits of any script (Hangul included), dots, hyphens,
    # and underscores; replace everything else
    safe_filename = re.sub(r'[^\w.-]', '_', filename)

    # Ensure filename is not empty and doesn't start with a dot
    if not safe_filename or safe_filename.startswith('.'):
        safe_filename = 'file_' + safe_filename

    return safe_filename


def validate_mime_type(file_content: bytes, filename: str) -> bool:
    """
    Validate file MIME type based on content (magic bytes)

    Returns True if the file is a valid audio file
    """
    # Audio file magic bytes (first few bytes)
    audio_signatures = {
        b'ID3': 'audio/mpeg',  # MP3 with ID3
        b'\xff\xfb': 'audio/mpeg',  # MP3
        b'\xff\xf3': 'audio/mpeg',  # MP3
        b'\xff\xf2': 'audio/mpeg',  # MP3
        b'RIFF': 'audio/wav',  # WAV
        b'fLaC': 'audio/flac',  # FLAC
        b'OggS': 'audio/ogg',  # OGG
        b'\x00\x00\x00\x20ftypM4A': 'audio/m4a',  # M4A
        b'\x00\x00\x00\x1cftypM4A': 'audio/m4a',  # M4A
    }

    # Check magic bytes
    for signature in audio_signatures:
        if file_content.startswith(signature):
            return True

    # Also check for ftyp (MP4/M4A container)
    if b'ftyp' in file_content[:32]:
        return True

    return False


def get_audio_duration_fast(file_path: str) -> float:
    """
    Get audio duration using ffprobe (fast method)

    This reads metadata from the file header without loading the entire audio.
    Falls back to None if ffprobe is not available or fails.
    """
    try:
        cmd = [
            'ffprobe',
            '-v', 'error',
            '-show_entries', 'format=duration',
            '-of', 'json',
            file_path
        ]
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=5)

        if result.returncode == 0:
            data = json.loads(result.stdout)
            duration = float(data['format']['duration'])
            return duration
    except (subprocess.TimeoutExpired, FileNotFoundError, KeyError, ValueError, json.JSONDecodeError) as e:
        logger.warning(f"Failed to get duration with ffprobe: {e}")

    return None


@app.get("/")
async def root():
    """Health check endpoint"""
    return {
        "status": "ok",
        "message": "Whisper WebUI API is running",
        "version": "1.0.0"
    }


@app.get("/api/info")
async def engine_info():
    """
    Describe the STT engine this backend runs, so the UI can label itself
    and hide options the engine handles on its own.
    """
    # Imported lazily: whisper_service pulls in torch/transformers.
    from whisper_service import active_engine

    faster = active_engine() == "faster"
    return {
        "engine": "faster-whisper" if faster else "Whisper",
        "model": settings.faster_whisper_model if faster else settings.whisper_model,
        # Both engines segment long audio internally (VAD for faster-whisper,
        # 30s pipeline windows for transformers); the per-job chunk options
        # are not read by the service.
        "manual_chunking": False,
        "max_chunk_sec": None,
        "enhancer": "Google Gemini",
        "enhancer_model": settings.gemini_model,
        "enhancer_configured": settings.gemini_configured,
    }


@app.post("/api/upload", response_model=UploadResponse)
async def upload_audio(file: UploadFile = File(...)):
    """
    Upload audio file for processing

    Supported formats: MP3, WAV, FLAC, AAC, OGG, M4A, WMA
    """
    logger.info(f"Uploading file: {file.filename}")

    # Validate file extension
    allowed_extensions = {'.mp3', '.wav', '.flac', '.aac', '.ogg', '.m4a', '.wma'}
    file_ext = Path(file.filename).suffix.lower()

    if file_ext not in allowed_extensions:
        logger.warning(f"Invalid file extension: {file_ext}")
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file format. Allowed formats: {', '.join(allowed_extensions)}"
        )

    # Sanitize filename to prevent path traversal
    safe_filename = sanitize_filename(file.filename)

    # Generate unique filename to prevent collisions
    unique_id = str(uuid.uuid4())[:8]
    name_without_ext = Path(safe_filename).stem.encode("utf-8")[:MAX_STEM_BYTES].decode("utf-8", "ignore")
    unique_filename = f"{name_without_ext}_{unique_id}{file_ext}"

    file_path = settings.upload_dir / unique_filename

    # Read file content for validation and saving
    file_content = await file.read()

    # Validate MIME type using magic bytes
    if not validate_mime_type(file_content[:32], file.filename):
        logger.warning(f"Invalid MIME type for file: {file.filename}")
        raise HTTPException(
            status_code=400,
            detail="Invalid file type. The file does not appear to be a valid audio file."
        )

    # Check file size before saving
    file_size = len(file_content)
    if file_size > settings.max_file_size_bytes:
        logger.warning(f"File too large: {file_size} bytes")
        raise HTTPException(
            status_code=400,
            detail=f"File too large. Maximum allowed size is {settings.max_file_size}."
        )

    # Save uploaded file
    try:
        with open(file_path, "wb") as buffer:
            buffer.write(file_content)
        logger.info(f"File saved: {unique_filename}")
    except Exception as e:
        logger.error(f"Failed to save file: {e}")
        raise HTTPException(
            status_code=500,
            detail="Failed to save uploaded file. Please try again."
        )

    # Get audio duration using fast ffprobe method
    duration = get_audio_duration_fast(str(file_path))

    return UploadResponse(
        filename=unique_filename,
        size=file_size,
        duration=duration
    )


@app.post("/api/transcribe", response_model=JobResponse)
async def create_transcribe_job(
    filename: str,
    request: TranscribeRequest,
    db: Session = Depends(get_db)
):
    """
    Create a new transcription job

    The job will be processed by Celery worker in parallel
    """
    # Verify file exists
    file_path = settings.upload_dir / filename
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="File not found")

    if request.auto_enhance and not settings.gemini_configured:
        raise HTTPException(status_code=400, detail=GEMINI_NOT_CONFIGURED)

    # Create job
    job = Job(
        job_type=JobType.TRANSCRIBE,
        status=JobStatus.PENDING,
        input_file=str(file_path),
        start_time=request.start_time,
        end_time=request.end_time,
        enable_timestamp=int(request.enable_timestamp),
        enable_chunked=int(request.enable_chunked),
        chunk_length=request.chunk_length,
        translate_to=request.translate_to,
        auto_enhance=int(request.auto_enhance),
        enhancement_prompt=request.enhancement_prompt
    )

    db.add(job)
    db.commit()
    db.refresh(job)

    # Submit to Celery worker queue (non-blocking)
    transcribe_audio_task.delay(job.id)
    logger.info(f"Submitted transcription job {job.id} to Celery queue")

    return JobResponse.from_orm(job)


@app.post("/api/enhance", response_model=JobResponse)
async def create_enhance_job(
    request: EnhanceRequest,
    db: Session = Depends(get_db)
):
    """
    Create a new enhancement job for an existing transcription

    The job will be processed by Celery worker in parallel
    """
    if not settings.gemini_configured:
        raise HTTPException(status_code=400, detail=GEMINI_NOT_CONFIGURED)

    # Get source job
    source_job = db.query(Job).filter(Job.id == request.job_id).first()

    if not source_job:
        raise HTTPException(status_code=404, detail="Source job not found")

    if source_job.status != JobStatus.COMPLETED:
        raise HTTPException(status_code=400, detail="Source job is not completed")

    if not source_job.output_file or not Path(source_job.output_file).exists():
        raise HTTPException(status_code=400, detail="Source transcript not found")

    # Create enhancement job
    job = Job(
        job_type=JobType.ENHANCE,
        status=JobStatus.PENDING,
        input_file=source_job.output_file,
        enhancement_prompt=request.enhancement_prompt,
        translate_to=request.translate_to
    )

    db.add(job)
    db.commit()
    db.refresh(job)

    # Submit to Celery worker queue (non-blocking)
    enhance_transcript_task.delay(job.id, request.job_id)
    logger.info(f"Submitted enhancement job {job.id} to Celery queue")

    return JobResponse.from_orm(job)


@app.get("/api/jobs", response_model=JobListResponse)
async def list_jobs(
    job_type: str = None,
    status: str = None,
    archived: int = None,
    q: str = None,
    limit: int = 100,
    offset: int = 0,
    db: Session = Depends(get_db)
):
    """
    List all jobs with optional filtering

    Query parameters:
    - job_type: Filter by job type (transcribe/enhance)
    - status: Filter by status (pending/processing/completed/failed)
    - archived: Filter by archive status (0=active, 1=archived, None=all)
    - q: Case-insensitive substring match on the input file name
    - limit: Maximum number of jobs to return
    - offset: Number of jobs to skip
    """
    query = db.query(Job)

    if job_type:
        query = query.filter(Job.job_type == job_type)

    if status:
        query = query.filter(Job.status == status)

    if archived is not None:
        query = query.filter(Job.archived == archived)

    if q:
        # Escape LIKE wildcards so a search for "50%" means the literal text.
        pattern = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        query = query.filter(Job.input_file.ilike(f"%{pattern}%", escape="\\"))

    total = query.count()
    jobs = query.order_by(Job.created_at.desc()).offset(offset).limit(limit).all()

    return JobListResponse(
        jobs=[JobResponse.from_orm(job) for job in jobs],
        total=total
    )


@app.get("/api/stats", response_model=StatsResponse)
async def get_stats(db: Session = Depends(get_db)):
    """Queue counts and today's completed transcription volume (UTC day)."""
    today = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    done_today = db.query(Job).filter(
        Job.job_type == JobType.TRANSCRIBE,
        Job.status == JobStatus.COMPLETED,
        Job.completed_at >= today,
    )
    return StatsResponse(
        running=db.query(Job).filter(Job.status == JobStatus.PROCESSING).count(),
        queued=db.query(Job).filter(Job.status == JobStatus.PENDING).count(),
        done_today=done_today.count(),
        audio_seconds_today=done_today.with_entities(func.coalesce(func.sum(Job.audio_duration), 0.0)).scalar() or 0.0,
    )


@app.get("/api/jobs/{job_id}", response_model=JobResponse)
async def get_job(job_id: int, db: Session = Depends(get_db)):
    """Get job details by ID"""
    job = db.query(Job).filter(Job.id == job_id).first()

    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    return JobResponse.from_orm(job)


@app.get("/api/jobs/{job_id}/result")
async def get_result(job_id: int, db: Session = Depends(get_db)):
    """Get job result content as JSON"""
    job = db.query(Job).filter(Job.id == job_id).first()

    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    if job.status != JobStatus.COMPLETED:
        raise HTTPException(status_code=400, detail="Job is not completed")

    if not job.output_file or not Path(job.output_file).exists():
        raise HTTPException(status_code=404, detail="Output file not found")

    # Read the markdown file
    with open(job.output_file, 'r', encoding='utf-8') as f:
        content = f.read()

    # Get the audio filename from input_file path
    audio_filename = Path(job.input_file).name

    return {
        "job_id": job.id,
        "filename": audio_filename,
        "audio_url": f"/api/uploads/{audio_filename}",
        "content": content,
        "has_timestamps": bool(job.enable_timestamp)
    }


@app.get("/api/jobs/{job_id}/download")
async def download_result(job_id: int, db: Session = Depends(get_db)):
    """Download job result file"""
    job = db.query(Job).filter(Job.id == job_id).first()

    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    if job.status != JobStatus.COMPLETED:
        raise HTTPException(status_code=400, detail="Job is not completed")

    if not job.output_file or not Path(job.output_file).exists():
        raise HTTPException(status_code=404, detail="Output file not found")

    return FileResponse(
        job.output_file,
        media_type="text/markdown",
        filename=Path(job.output_file).name
    )


@app.put("/api/jobs/{job_id}/archive")
async def archive_job(job_id: int, db: Session = Depends(get_db)):
    """Archive a job"""
    job = db.query(Job).filter(Job.id == job_id).first()

    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    job.archived = 1
    db.commit()
    db.refresh(job)

    return JobResponse.from_orm(job)


@app.put("/api/jobs/{job_id}/unarchive")
async def unarchive_job(job_id: int, db: Session = Depends(get_db)):
    """Unarchive a job"""
    job = db.query(Job).filter(Job.id == job_id).first()

    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    job.archived = 0
    db.commit()
    db.refresh(job)

    return JobResponse.from_orm(job)


@app.delete("/api/jobs/{job_id}")
async def delete_job(job_id: int, db: Session = Depends(get_db)):
    """Delete a job and its associated files"""
    job = db.query(Job).filter(Job.id == job_id).first()

    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    # Delete output file if exists
    if job.output_file and Path(job.output_file).exists():
        Path(job.output_file).unlink()

    # Delete job from database
    db.delete(job)
    db.commit()

    return {"message": "Job deleted successfully"}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host=settings.backend_host, port=settings.backend_port)
