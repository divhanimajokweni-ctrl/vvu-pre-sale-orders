#!/usr/bin/env python3
"""
VVU Security Sentinel - Perspective Homography & Ground Calibration Utility
File: Kariega/sentinel/calibrate_zone.py

Computes 3x3 homography matrix H mapping 2D camera pixels to real-world ground meters.
Saves configuration to Kariega/sentinel/config/zones.json.
"""

import os
import json
import numpy as np
import cv2

DEFAULT_CONFIG_PATH = os.path.join(os.path.dirname(__file__), "config", "zones.json")

def compute_homography(source_quad, target_quad):
    """
    Computes 3x3 Perspective Homography matrix H using OpenCV.
    source_quad: 4x2 list of [x, y] pixel coordinates
    target_quad: 4x2 list of [X, Y] real-world meters
    """
    src_pts = np.array(source_quad, dtype=np.float32)
    dst_pts = np.array(target_quad, dtype=np.float32)
    H, status = cv2.findHomography(src_pts, dst_pts)
    return H

def transform_pixel_to_meters(pixel_pt, H):
    """
    Transforms a [x, y] pixel point to [X, Y] ground meters using Homography matrix H.
    """
    pt = np.array([pixel_pt[0], pixel_pt[1], 1.0], dtype=np.float32)
    res = np.dot(H, pt)
    if res[2] != 0:
        return [float(res[0] / res[2]), float(res[1] / res[2])]
    return [0.0, 0.0]

def update_zone_calibration(camera_id, source_quad, target_quad, config_path=DEFAULT_CONFIG_PATH):
    """
    Updates or inserts calibration for camera_id in zones.json.
    """
    os.makedirs(os.path.dirname(config_path), exist_ok=True)
    zones = {}
    if os.path.exists(config_path):
        with open(config_path, 'r') as f:
            try:
                zones = json.load(f)
            except Exception:
                zones = {}
    
    H = compute_homography(source_quad, target_quad)
    
    if camera_id not in zones:
        zones[camera_id] = {
            "camera_id": camera_id,
            "description": f"Camera {camera_id} Calibrated Zone",
            "outer_buffer_poly": [[80, 150], [1200, 150], [1280, 720], [0, 720]],
            "restricted_gate_poly": [[400, 300], [880, 300], [950, 650], [330, 650]],
            "dwell_threshold_s": 10.0,
            "sprint_threshold_kmh": 12.0,
            "wall_climb_aspect_ratio_max": 1.25,
            "wall_climb_sustain_s": 2.0,
            "dropped_bag_dwell_s": 15.0,
            "stream_loss_timeout_s": 15.0
        }
    
    zones[camera_id]["source_quad"] = source_quad
    zones[camera_id]["target_quad"] = target_quad
    zones[camera_id]["homography_matrix"] = H.tolist()
    
    with open(config_path, 'w') as f:
        json.dump(zones, f, indent=2)
    
    return zones[camera_id], H

def load_zone_calibration(camera_id, config_path=DEFAULT_CONFIG_PATH):
    """
    Loads zone config for camera_id and returns (config_dict, H_matrix).
    """
    if not os.path.exists(config_path):
        raise FileNotFoundError(f"Config path {config_path} not found.")
    
    with open(config_path, 'r') as f:
        zones = json.load(f)
    
    if camera_id not in zones:
        raise KeyError(f"Camera ID {camera_id} not found in {config_path}")
    
    cfg = zones[camera_id]
    source_quad = cfg["source_quad"]
    target_quad = cfg["target_quad"]
    
    if "homography_matrix" in cfg:
        H = np.array(cfg["homography_matrix"], dtype=np.float32)
    else:
        H = compute_homography(source_quad, target_quad)
        cfg["homography_matrix"] = H.tolist()
    
    return cfg, H

if __name__ == "__main__":
    import sys
    print("=== VVU Security Sentinel - Ground Homography Calibration ===")
    cam_id = "CAM-01"
    src = [[200, 150], [1080, 150], [1200, 700], [80, 700]]
    dst = [[0.0, 0.0], [6.0, 0.0], [6.0, 15.0], [0.0, 15.0]]
    cfg, H = update_zone_calibration(cam_id, src, dst)
    print(f"Calibrated {cam_id} successfully.")
    print("Homography Matrix H:\n", H)
    test_px = [640, 700]
    meters = transform_pixel_to_meters(test_px, H)
    print(f"Pixel test {test_px} -> Ground meters: {meters}")
