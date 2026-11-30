#!/usr/bin/env python3
from validate.validator import validate

def test_fail_never_flipped():
    assert validate("FAIL", "NORMAL")["state"] == "FAIL"
    assert validate("FAIL", "SUSPECT")["state"] == "FAIL"

def test_pass_normal():
    assert validate("PASS", "NORMAL")["state"] == "PASS"

def test_pass_suspect():
    assert validate("PASS", "SUSPECT")["state"] == "SUSPECT"
