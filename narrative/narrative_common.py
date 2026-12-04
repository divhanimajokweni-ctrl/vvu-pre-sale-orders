#!/usr/bin/env python3
"""Shared prompt / fallback / eval inputs for Narrative Twin."""
import json
def build_prompt(d):
    return f"INPUT: node={d.get('node')} pressure_kpa={d.get('pressure_kpa')} flow_lpm={d.get('flow_lpm')} score={d.get('score')} state={d.get('state')} photo={d.get('photo')} OUTPUT_STORY:"
def plain_report(d):
    if d.get('state')=="SENSOR_ABSENT" or d.get('pressure_kpa') is None:
        flow = f"Flow is {d.get('flow_lpm')} L/min. " if d.get('flow_lpm') is not None else ""
        return f"Node {d.get('node')} reports no sensor data. {flow}State is SENSOR_ABSENT. Photo: {d.get('photo')}. We don't invent readings. Go and check the wire."
    return f"Node {d.get('node')} reports pressure {d.get('pressure_kpa')} kPa and flow {d.get('flow_lpm')} L/min. Score is {d.get('score')}. State is {d.get('state')}. Photo: {d.get('photo')}. We don't invent readings."
# 8 out-of-range eval inputs - model never saw these numbers
EVAL_INPUTS=[
 {"node":"node-01","pressure_kpa":251,"flow_lpm":71,"score":0.88,"state":"LEAK","photo":"PENDING_MANUAL"},
 {"node":"node-02","pressure_kpa":345,"flow_lpm":90,"score":0.97,"state":"LEAK","photo":"PENDING_MANUAL"},
 {"node":"node-01","pressure_kpa":295,"flow_lpm":42,"score":0.31,"state":"NOMINAL","photo":"NONE"},
 {"node":"node-02","pressure_kpa":310,"flow_lpm":38,"score":0.62,"state":"NOMINAL","photo":"NONE"},
 {"node":"node-01","pressure_kpa":None,"flow_lpm":None,"score":None,"state":"SENSOR_ABSENT","photo":"NONE"},
 {"node":"node-02","pressure_kpa":None,"flow_lpm":None,"score":None,"state":"SENSOR_ABSENT","photo":"NONE"},
 {"node":"node-01","pressure_kpa":260,"flow_lpm":68,"score":0.71,"state":"LEAK","photo":"PENDING_MANUAL"},
 {"node":"node-02","pressure_kpa":None,"flow_lpm":44,"score":None,"state":"SENSOR_ABSENT","photo":"NONE"},
]
