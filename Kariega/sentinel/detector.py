#!/usr/bin/env python3
"""
VVU Security Sentinel & God's-Eye Perimeter CV Pipeline - Detector Engine
File: Kariega/sentinel/detector.py

Two-Stage Detection & Tracking Engine:
- Stage 1: Fast D1 Sub-Stream Tracking & Homography Ground Velocity (704x576 / 640x480 @ 15 FPS)
- Stage 2: Full-Res Main-Stream Zoomed Person-Crop Inspection & High-Res Snapshots (1080p / 4K)
- Fail-Closed WEAPON_MODEL_ABSENT Status (No-Primitives Law: Never fabricate firearm detections)
- Stream Watchdog: CAMERA_STREAM_ABSENT emission if stream drops for > 15s.
"""

import os
import sys
import time
import json
import hashlib
import numpy as np
import cv2
import requests
from pathlib import Path

SENTINEL_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SENTINEL_DIR))

from calibrate_zone import load_zone_calibration, transform_pixel_to_meters

COMMS_BRIDGE_URL = os.getenv("COMMS_BRIDGE_URL", "http://127.0.0.1:3021/event")
INGESTION_URL = os.getenv("INGESTION_URL", "http://127.0.0.1:3013/api/ingest")
# Loopback shared secret (Audit Part 2, Finding #4): attached to every house POST.
SERVICE_TOKEN = os.getenv("VVU_SERVICE_TOKEN", "")
HOUSE_HEADERS = {"X-VVU-Token": SERVICE_TOKEN} if SERVICE_TOKEN else {}
SNAPSHOT_DIR = SENTINEL_DIR / "snapshots"
CONFIG_PATH = SENTINEL_DIR / "config" / "zones.json"
WEAPON_WEIGHTS_PATH = SENTINEL_DIR / "config" / "weapon_yolov8n.onnx"

SNAPSHOT_DIR.mkdir(parents=True, exist_ok=True)

class TrackedEntity:
    def __init__(self, track_id, label, bbox, confidence=0.8):
        self.track_id = track_id
        self.label = label
        self.bbox = bbox  # [x, y, w, h] on sub-stream frame
        self.confidence = confidence
        self.first_seen = time.time()
        self.last_seen = time.time()
        self.history = []  # [(timestamp, ground_x, ground_y, aspect_ratio)]
        self.dwell_start_gate = None
        self.stationary_start = None
        self.threat_state = "CLEAR"
        self.weapon_detected = False
        self.weapon_model_status = "WEAPON_MODEL_ABSENT"

    def update_position(self, bbox, ground_meters, timestamp):
        self.last_seen = timestamp
        self.bbox = bbox
        x, y, w, h = bbox
        aspect_ratio = float(h) / float(w) if w > 0 else 2.0
        self.history.append((timestamp, ground_meters[0], ground_meters[1], aspect_ratio))
        if len(self.history) > 30:
            self.history.pop(0)

    def compute_speed_kmh(self):
        if len(self.history) < 2:
            return 0.0
        t0, x0, y0, _ = self.history[-1]
        prev = self.history[0]
        for item in reversed(self.history[:-1]):
            if (t0 - item[0]) >= 0.3:
                prev = item
                break
        dt = t0 - prev[0]
        if dt <= 0.05:
            return 0.0
        dx = x0 - prev[1]
        dy = y0 - prev[2]
        dist_m = np.sqrt(dx*dx + dy*dy)
        speed_m_s = dist_m / dt
        return float(speed_m_s * 3.6)

    def compute_aspect_ratio_history(self):
        if not self.history:
            x, y, w, h = self.bbox
            return float(h)/float(w) if w > 0 else 2.0
        return self.history[-1][3]


class SecuritySentinelDetector:
    def __init__(self, camera_id="CAM-01", video_source=0, config_path=CONFIG_PATH):
        self.camera_id = camera_id
        self.video_source = video_source
        self.config_path = Path(config_path)
        
        try:
            self.zone_cfg, self.H = load_zone_calibration(self.camera_id, str(self.config_path))
        except Exception:
            self.zone_cfg = {
                "dwell_threshold_s": 10.0,
                "sprint_threshold_kmh": 12.0,
                "wall_climb_aspect_ratio_max": 1.25,
                "wall_climb_sustain_s": 2.0,
                "dropped_bag_dwell_s": 15.0,
                "stream_loss_timeout_s": 15.0,
                "outer_buffer_poly": [[80, 150], [1200, 150], [1280, 720], [0, 720]],
                "restricted_gate_poly": [[400, 300], [880, 300], [950, 650], [330, 650]]
            }
            src = [[200, 150], [1080, 150], [1200, 700], [80, 700]]
            dst = [[0.0, 0.0], [6.0, 0.0], [6.0, 15.0], [0.0, 15.0]]
            self.H = cv2.getPerspectiveTransform(np.array(src, dtype=np.float32), np.array(dst, dtype=np.float32))

        self.stream_loss_timeout_s = self.zone_cfg.get("stream_loss_timeout_s", 15.0)
        self.dwell_threshold_s = self.zone_cfg.get("dwell_threshold_s", 10.0)
        self.sprint_threshold_kmh = self.zone_cfg.get("sprint_threshold_kmh", 12.0)
        self.wall_climb_ar_max = self.zone_cfg.get("wall_climb_aspect_ratio_max", 1.25)
        self.wall_climb_sustain_s = self.zone_cfg.get("wall_climb_sustain_s", 2.0)
        
        self.tracks = {}
        self.next_track_id = 1
        self.last_frame_time = time.time()
        self.stream_absent_emitted = False
        
        self.outer_poly = np.array(self.zone_cfg.get("outer_buffer_poly", [[80, 150], [1200, 150], [1280, 720], [0, 720]]), dtype=np.int32)
        self.gate_poly = np.array(self.zone_cfg.get("restricted_gate_poly", [[400, 300], [880, 300], [950, 650], [330, 650]]), dtype=np.int32)

        # Secondary Weapon Weights & Fail-Closed Status
        self.weapon_net = None
        self.weapon_model_status = "WEAPON_MODEL_ABSENT"
        self._init_weapon_model()

    def _init_weapon_model(self):
        """Attempts to load secondary weapon weights. Fails closed gracefully if absent."""
        if WEAPON_WEIGHTS_PATH.exists():
            try:
                self.weapon_net = cv2.dnn.readNetFromONNX(str(WEAPON_WEIGHTS_PATH))
                self.weapon_model_status = "WEAPON_MODEL_ACTIVE"
            except Exception as e:
                self.weapon_net = None
                self.weapon_model_status = "WEAPON_MODEL_ABSENT"
        else:
            self.weapon_net = None
            self.weapon_model_status = "WEAPON_MODEL_ABSENT"

    def is_point_in_poly(self, px_pt, poly):
        return cv2.pointPolygonTest(poly, (float(px_pt[0]), float(px_pt[1])), False) >= 0

    def stage1_scan(self, frame):
        """Stage 1: Fast D1 Sub-Stream Scan (704x576 / 640x480 @ 15 FPS)"""
        detections = []
        hog = cv2.HOGDescriptor()
        hog.setSVMDetector(cv2.HOGDescriptor_getDefaultPeopleDetector())
        boxes, weights = hog.detectMultiScale(frame, winStride=(8,8), padding=(8,8), scale=1.05)
        
        for i, (bx, by, bw, bh) in enumerate(boxes):
            if weights[i] >= 0.35:
                detections.append({
                    "label": "person",
                    "bbox": [int(bx), int(by), int(bw), int(bh)],
                    "conf": float(weights[i])
                })
                
        return detections

    def stage2_crop_weapon_inspection(self, main_frame, person_bbox_main):
        """Stage 2: Full-Res Main-Stream Zoomed Person-Crop Inspection with 15% Padding.
        Obeys No-Primitives Law: returns WEAPON_MODEL_ABSENT when custom weights are missing.
        """
        if self.weapon_net is None or self.weapon_model_status == "WEAPON_MODEL_ABSENT":
            return False, 0.0, None, "WEAPON_MODEL_ABSENT"

        h_img, w_img = main_frame.shape[:2]
        x, y, w, h = person_bbox_main
        
        pad_w = int(w * 0.15)
        pad_h = int(h * 0.15)
        
        x1 = max(0, x - pad_w)
        y1 = max(0, y - pad_h)
        x2 = min(w_img, x + w + pad_w)
        y2 = min(h_img, y + h + pad_h)
        
        crop = main_frame[y1:y2, x1:x2]
        if crop.size == 0:
            return False, 0.0, None, "WEAPON_MODEL_ABSENT"

        try:
            blob = cv2.dnn.blobFromImage(crop, 1/255.0, (224, 224), (0,0,0), swapRB=True, crop=False)
            self.weapon_net.setInput(blob)
            outs = self.weapon_net.forward()
            conf = float(np.max(outs))
            if conf >= 0.55:
                return True, conf, "firearm", "WEAPON_MODEL_ACTIVE"
        except Exception:
            pass

        return False, 0.0, None, "WEAPON_MODEL_ACTIVE"

    def process_frame(self, frame, main_frame=None, timestamp=None):
        """Dual-Stream Frame Processor:
        - `frame`: Fast D1 sub-stream for Stage 1 scanning, tracking & Homography speed
        - `main_frame`: Full-res main-stream (1080p/4K) for Stage 2 crop zoom & high-res snapshots
        """
        if timestamp is None:
            timestamp = time.time()
        self.last_frame_time = timestamp
        self.stream_absent_emitted = False
        
        if main_frame is None:
            main_frame = frame

        sub_h, sub_w = frame.shape[:2]
        main_h, main_w = main_frame.shape[:2]
        
        scale_x = float(main_w) / float(sub_w) if sub_w > 0 else 1.0
        scale_y = float(main_h) / float(sub_h) if sub_h > 0 else 1.0

        raw_detections = self.stage1_scan(frame)
        
        updated_track_ids = set()
        for det in raw_detections:
            bbox = det["bbox"]  # [x, y, w, h] on sub-stream
            label = det["label"]
            conf = det["conf"]
            
            contact_px = [bbox[0] + bbox[2] / 2.0, bbox[1] + bbox[3]]
            ground_m = transform_pixel_to_meters(contact_px, self.H)
            
            best_id = None
            min_dist = 100.0
            for tid, track in self.tracks.items():
                if track is not None and track.label == label and tid not in updated_track_ids:
                    tx, ty, tw, th = track.bbox
                    dist = np.sqrt((bbox[0]-tx)**2 + (bbox[1]-ty)**2)
                    if dist < min_dist and dist < 120.0:
                        min_dist = dist
                        best_id = tid
                        
            if best_id is None:
                best_id = self.next_track_id
                self.next_track_id += 1
                self.tracks[best_id] = TrackedEntity(best_id, label, bbox, conf)
                
            self.tracks[best_id].update_position(bbox, ground_m, timestamp)
            updated_track_ids.add(best_id)
            
            if label == "person":
                # Map sub-stream person bbox to full-res main_frame bbox
                main_bbox = [
                    int(bbox[0] * scale_x),
                    int(bbox[1] * scale_y),
                    int(bbox[2] * scale_x),
                    int(bbox[3] * scale_y)
                ]
                weapon_found, w_conf, w_label, w_status = self.stage2_crop_weapon_inspection(main_frame, main_bbox)
                self.tracks[best_id].weapon_model_status = w_status
                if weapon_found:
                    self.tracks[best_id].weapon_detected = True

        alerts_emitted = []
        for tid, track in list(self.tracks.items()):
            if track is None:
                continue
            if (timestamp - track.last_seen) > 3.0:
                continue
                
            x, y, w, h = track.bbox
            contact_px = [x + w/2.0, y + h]
            speed_kmh = track.compute_speed_kmh()
            aspect_ratio = track.compute_aspect_ratio_history()
            
            in_outer = self.is_point_in_poly(contact_px, self.outer_poly)
            in_gate = self.is_point_in_poly(contact_px, self.gate_poly)
            
            new_threat = "CLEAR"
            
            if track.weapon_detected:
                new_threat = "WEAPON_DETECTED"
            elif track.label in ["backpack", "handbag", "suitcase"] and in_outer:
                if track.stationary_start is None:
                    track.stationary_start = timestamp
                elif (timestamp - track.stationary_start) >= self.zone_cfg.get("dropped_bag_dwell_s", 15.0):
                    new_threat = "DROPPED_BAG_ALERT"
            elif track.label == "person":
                if in_gate:
                    if track.dwell_start_gate is None:
                        track.dwell_start_gate = timestamp
                    elif (timestamp - track.dwell_start_gate) >= self.dwell_threshold_s:
                        new_threat = "GATE_LOITER"
                else:
                    track.dwell_start_gate = None
                    
                if speed_kmh >= self.sprint_threshold_kmh and in_outer:
                    new_threat = "SPRINT_INTRUDER"
                elif aspect_ratio < self.wall_climb_ar_max and in_outer and (timestamp - track.first_seen) >= self.wall_climb_sustain_s:
                    new_threat = "WALL_CLIMB_POSTURE"
                elif in_outer and new_threat == "CLEAR":
                    new_threat = "TIER1_HOT_PERIMETER"
                    
            if new_threat != "CLEAR" and new_threat != track.threat_state:
                track.threat_state = new_threat
                alert_payload = self.emit_threat_alert(frame, main_frame, track, speed_kmh, timestamp)
                alerts_emitted.append(alert_payload)

        self.render_overlays(frame)
        return frame, alerts_emitted

    def emit_threat_alert(self, sub_frame, main_frame, track, speed_kmh, timestamp):
        """Generates high-res snapshot from main_frame and dispatches threat payload."""
        snap_filename = f"{self.camera_id}_track{track.track_id}_{int(timestamp)}.jpg"
        snap_path = SNAPSHOT_DIR / snap_filename
        
        # Save crisp snapshot from full-res main_frame
        cv2.imwrite(str(snap_path), main_frame if main_frame is not None else sub_frame)
        
        with open(snap_path, "rb") as f:
            snap_sha256 = hashlib.sha256(f.read()).hexdigest()
            
        dwell_s = (timestamp - track.dwell_start_gate) if track.dwell_start_gate else (timestamp - track.first_seen)
        
        sub_h, sub_w = sub_frame.shape[:2]
        main_h, main_w = (main_frame.shape[:2]) if main_frame is not None else (sub_h, sub_w)

        payload = {
            "event_type": f"ALERT:{track.threat_state}",
            "threat_type": track.threat_state,
            "status": "ACTIVE_THREAT" if track.threat_state != "TIER1_HOT_PERIMETER" else "PERIMETER_WARNING",
            "camera_id": self.camera_id,
            "track_id": track.track_id,
            "label": track.label,
            "confidence": track.confidence,
            "bbox": track.bbox,
            "speed_kmh": round(speed_kmh, 2),
            "dwell_s": round(dwell_s, 2),
            "sub_stream_res": f"{sub_w}x{sub_h}",
            "main_stream_res": f"{main_w}x{main_h}",
            "weapon_model_status": track.weapon_model_status,
            "snapshot_filename": snap_filename,
            "snapshot_sha256": snap_sha256,
            "timestamp": int(timestamp),
            "timestamp_iso": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(timestamp))
        }
        
        for url in [COMMS_BRIDGE_URL, INGESTION_URL]:
            try:
                requests.post(url, json=payload, headers=HOUSE_HEADERS, timeout=1.0)
            except Exception:
                pass

        return payload

    def check_stream_watchdog(self, current_time=None):
        if current_time is None:
            current_time = time.time()
            
        elapsed = current_time - self.last_frame_time
        if elapsed > self.stream_loss_timeout_s and not self.stream_absent_emitted:
            self.stream_absent_emitted = True
            absent_payload = {
                "event_type": "CAMERA_STREAM_ABSENT",
                "threat_type": "CAMERA_STREAM_ABSENT",
                "status": "FAIL_CLOSED_STREAM_LOSS",
                "camera_id": self.camera_id,
                "elapsed_stale_s": round(elapsed, 2),
                "weapon_model_status": self.weapon_model_status,
                "timestamp": int(current_time),
                "timestamp_iso": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(current_time)),
                "note": f"Stream lost on {self.camera_id} for > {self.stream_loss_timeout_s}s. No primitives interpolated (No-Primitives Law)."
            }
            
            for url in [COMMS_BRIDGE_URL, INGESTION_URL]:
                try:
                    requests.post(url, json=absent_payload, headers=HOUSE_HEADERS, timeout=1.0)
                except Exception:
                    pass

            return absent_payload
        return None

    def render_overlays(self, frame):
        cv2.polylines(frame, [self.outer_poly], True, (0, 255, 255), 2)
        cv2.polylines(frame, [self.gate_poly], True, (0, 0, 255), 2)
        
        for tid, track in self.tracks.items():
            if track is None:
                continue
            x, y, w, h = track.bbox
            color = (0, 255, 0)
            if track.threat_state == "TIER1_HOT_PERIMETER":
                color = (0, 255, 255)
            elif track.threat_state != "CLEAR":
                color = (0, 0, 255)
                
            cv2.rectangle(frame, (x, y), (x+w, y+h), color, 2)
            
            speed = track.compute_speed_kmh()
            label_text = f"ID:{tid} {track.label} {speed:.1f}km/h [{track.threat_state}] ({track.weapon_model_status})"
            cv2.putText(frame, label_text, (x, max(20, y-10)), cv2.FONT_HERSHEY_SIMPLEX, 0.45, color, 1)

if __name__ == "__main__":
    print("=== VVU Security Sentinel - Detector Dual-Stream & Weapon Model Verification Run ===")
    detector = SecuritySentinelDetector(camera_id="CAM-01")
    
    sub_frame = np.zeros((480, 640, 3), dtype=np.uint8)
    main_frame = np.zeros((1080, 1920, 3), dtype=np.uint8)
    
    cv2.rectangle(sub_frame, (250, 150), (350, 350), (200, 200, 200), -1)
    cv2.rectangle(main_frame, (750, 337), (1050, 787), (200, 200, 200), -1)
    
    out_frame, alerts = detector.process_frame(sub_frame, main_frame=main_frame)
    print(f"Processed test dual-stream frames. Weapon Model Status: {detector.weapon_model_status}. Emitted {len(alerts)} alerts.")
    
    time.sleep(1.0)
    absent_alert = detector.check_stream_watchdog(time.time() + 20.0)
    print("Watchdog Test Result:", absent_alert)
