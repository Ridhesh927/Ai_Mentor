import asyncio
import sys
import pytest
from backend.services.media_processor import run_ffmpeg_command


@pytest.mark.asyncio
@pytest.mark.parametrize("timeout", [float("nan"), float("inf"), -1, 0])
async def test_nonfinite_or_nonpositive_timeout_rejected(timeout):
    with pytest.raises(ValueError):
        await run_ffmpeg_command(["ffmpeg", "-version"], timeout=timeout)


@pytest.mark.asyncio
async def test_timeout_removes_only_explicit_new_output(tmp_path):
    target = str(tmp_path / "partial")
    args = [sys.executable, "-c", "import time,sys;open(sys.argv[1],'w').close();time.sleep(10)", target]
    code, error = await run_ffmpeg_command(args, timeout=0.5, output_path=target)
    assert code != 0 and "timed out" in error
    assert not (tmp_path / "partial").exists()


@pytest.mark.asyncio
async def test_failed_command_never_deletes_existing_input(tmp_path):
    original = tmp_path / "original"
    original.write_text("original")
    args = [sys.executable, "-c", "raise SystemExit(1)", str(original)]
    for output in (None, str(original)):
        code, _ = await run_ffmpeg_command(args, output_path=output)
        assert code != 0
        assert original.read_text() == "original"


@pytest.mark.asyncio
async def test_cancellation_cleans_partial_output(tmp_path):
    target = tmp_path / "partial"
    args = [sys.executable, "-c", "import time,sys;open(sys.argv[1],'w').close();time.sleep(10)", str(target)]
    task = asyncio.create_task(run_ffmpeg_command(args, output_path=str(target)))
    for _ in range(100):
        if target.exists():
            break
        await asyncio.sleep(0.02)
    assert target.exists()
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    assert not target.exists()
