# Phase 2: Add ESP32-S3-CAM 3-frame burst on score > 0.62. Not in scope for Phase 1.

Phase 1 ships with NO camera (no ESP32-S3-CAM hardware purchased yet).
Leak alerts carry `photo_proof: "PENDING_MANUAL"` and are proven with a
manual phone photo via `POST /api/alerts/{alert_id}/photo`.

When the S3-CAM arrives (Phase 2):
- On Twin score > 0.62, the CAM node captures a 3-frame burst automatically.
- Burst frames attach to the alert as `photo_proof: "CAM_AUTO_BURST"`.
- The manual phone-photo path REMAINS as the fallback when the CAM is
  offline (fail-closed: alert creation never blocks on camera availability).

Do not write CAM code before the hardware exists.
