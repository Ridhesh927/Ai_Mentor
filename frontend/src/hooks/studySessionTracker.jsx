import { useCallback, useEffect, useRef } from "react";
import { apiFetch } from "../lib/api";

const TRACKING_INTERVAL = 60 * 1000; // 60 seconds

/**
 * Tracks active study time and records it through the analytics API.
 *
 * Usage:
 * const { startTracking, stopTracking } = useStudySessionTracker();
 */
const useStudySessionTracker = () => {
  const timerRef = useRef(null);
  const lastStartTimeRef = useRef(null);
  const elapsedSecondsRef = useRef(0);
  const isTrackingRef = useRef(false);
  const requestInProgressRef = useRef(false);

  /**
   * Save accumulated study time.
   * Backend expects hours, not seconds or minutes.
   */
  const saveStudyTime = useCallback(async () => {
    if (
      requestInProgressRef.current ||
      elapsedSecondsRef.current <= 0
    ) {
      return;
    }

    requestInProgressRef.current = true;

    try {
      // Process accumulated time sequentially.
      while (elapsedSecondsRef.current > 0) {
        const secondsToSave = elapsedSecondsRef.current;

        // Reset the batch before sending the request.
        elapsedSecondsRef.current = 0;

        try {
          const hours = secondsToSave / 3600;

          const response = await apiFetch(
            "/api/analytics/study-session",
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                hours,
                date: new Date().toISOString(),
              }),
            },
          );

          if (!response.ok) {
            throw new Error("Study session could not be saved");
          }
        } catch {
          // Tracking failures must not interrupt video playback.
          // Failed batches are intentionally ignored.
        }
      }
    } finally {
      requestInProgressRef.current = false;
    }
  }, []);

  /**
   * Calculate time spent actively watching the video.
   */
  const accumulateTime = useCallback(() => {
    if (
      !isTrackingRef.current ||
      lastStartTimeRef.current === null
    ) {
      return;
    }

    const now = Date.now();

    const elapsedSeconds =
      (now - lastStartTimeRef.current) / 1000;

    elapsedSecondsRef.current += elapsedSeconds;

    lastStartTimeRef.current = now;
  }, []);

  /**
   * Start tracking when video playback begins.
   */
  const startTracking = useCallback(() => {
    if (isTrackingRef.current) return;

    isTrackingRef.current = true;
    lastStartTimeRef.current = Date.now();

    timerRef.current = setInterval(() => {
      accumulateTime();
      void saveStudyTime();
    }, TRACKING_INTERVAL);
  }, [accumulateTime, saveStudyTime]);

  /**
   * Stop tracking when video is paused or ended.
   */
  const stopTracking = useCallback(() => {
    if (!isTrackingRef.current) return;

    // Capture remaining playback time.
    accumulateTime();

    isTrackingRef.current = false;
    lastStartTimeRef.current = null;

    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    // Immediately save accumulated study time.
    void saveStudyTime();
  }, [accumulateTime, saveStudyTime]);

  /**
   * Cleanup when VideoPlayer unmounts.
   */
  useEffect(() => {
    return () => {
      if (isTrackingRef.current) {
        accumulateTime();
      }

      isTrackingRef.current = false;
      lastStartTimeRef.current = null;

      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }

      // Attempt to save remaining study time.
      void saveStudyTime();
    };
  }, [accumulateTime, saveStudyTime]);

  return {
    startTracking,
    stopTracking,
  };
};

export default useStudySessionTracker;