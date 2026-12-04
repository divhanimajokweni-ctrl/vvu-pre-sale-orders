#!/usr/bin/env python3
"""Validator: FAIL is absolute. VAE flag is advisory only."""

def validate(validator_status: str, vae_flag: str) -> dict:
    if validator_status == "FAIL":
        return {"state": "FAIL", "vae_flag": vae_flag, "reason": "sensor/validator FAIL - VAE cannot override"}
    if vae_flag == "SUSPECT":
        return {"state": "SUSPECT", "vae_flag": vae_flag, "reason": "VAE flag - human check needed"}
    return {"state": "PASS", "vae_flag": vae_flag, "reason": "normal"}
