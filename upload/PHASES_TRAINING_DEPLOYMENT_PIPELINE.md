# Surveillance Object Detection Training & Deployment Pipeline
# For edge-based weapon/human detection with <35% confidence snipping

## Pipeline Overview
This pipeline trains YOLO models on surveillance datasets, deploys to edge agents,
and integrates with the kilo orchestrator + VVU dashboard for monitoring and alerting.

---

## Phase 1: Dataset Acquisition 📦

### 1.1 Select Dataset
| Dataset | Source | Size | Classes | Notes |
|---------|--------|------|---------|-------|
| **CCTV-80** | Hugging Face `ourafla/cctv-80` | 11,511 images | 80 (COCO order) | Viewpoint-filtered surveillance compilation |
| **BMD-45** | Hugging Face `iisc-aim/BMD-45` | 45,986 images | 14 vehicle classes | Urban traffic, 3.6K CCTV cameras |
| **UVH-26** | Hugging Face `iisc-aim/UVH-26` | 26,646 images | 14 vehicle classes | Indian traffic, hackathon-annotated |
| **CCTV-ATM-Robbery** | Hugging Face `Simuletic/` | 237 sample / 3,000 full | offender, victim, gun, knife | Synthetic CCTV, weapon detection |
| **DETRAC** | PlatformUltralytics | 84,778 images | cars, buses, vans | Highway traffic, 70K train / 14K test |

### 1.2 Download & Prepare
```bash
# Example: CCTV-80 from Hugging Face
huggingface-cli download ourafla/cctv-80 --repo-type dataset

# Extract and organize
cd /path/to/datasets
ls cctv-80/dataset/
# Expected structure:
# dataset/data.yaml
# dataset/images/train/
# dataset/images/val/
# dataset/images/test/
# dataset/labels/train/
# dataset/labels/val/
# dataset/labels/test/
```

### 1.3 Create data.yaml
```yaml
path: /path/to/dataset

train: images/train
val: images/val

nc: 80  # number of classes
names: ['person', 'bicycle', 'car', 'motorcycle', 'airplane', 'bus', 'train', 'truck', 'boat', 'traffic light', 'fire hydrant', 'stop sign', 'parking meter', 'bench', 'bird', 'cat', 'dog', 'horse', 'sheep', 'cow', 'elephant', 'bear', 'zebra', 'giraffe', 'backpack', 'umbrella', 'handbag', 'tie', 'suitcase', 'frisbee', 'skis', 'snowboard', 'sports ball', 'kite', 'baseball bat', 'baseball glove', 'skateboard', 'surfboard', 'tennis racket', 'bottle', 'wine glass', 'cup', 'fork', 'knife', 'spoon', 'bowl', 'banana', 'apple', 'sandwich', 'orange', 'broccoli', 'carrot', 'hot dog', 'pizza', 'donut', 'cake', 'chair', 'couch', 'potted plant', 'bed', 'dining table', 'toilet', 'tv', 'laptop', 'mouse', 'remote', 'keyboard', 'cell phone', 'microwave', 'oven', 'toaster', 'sink', 'refrigerator', 'book', 'clock', 'vase', 'scissors', 'teddy bear', 'hair drier', 'toothbrush']
```

---

## Phase 2: Model Training 🤖

### 2.1 Install Training Dependencies
```bash
pip install ultralytics opencv-python
# Or in Docker:
# nvidia/cuda:12.1.0-runtime-ubuntu22.04
```

### 2.2 Train YOLOv8 Model
```python
from ultralytics import YOLO

# Load pretrained model
model = YOLO("yolov8n.pt")  # nano - fastest, least accurate

# Train on surveillance data
results = model.train(
    data="dataset/data.yaml",
    epochs=50,              # Phase 1: 50 epochs on labeled data
    imgsz=640,              # Input image size
    batch=16,               # Batch size (adjust for GPU VRAM)
    patience=10,            # Early stopping
    save=True,              # Save checkpoints
    project="runs/train/",
    name="yolov8n-surveillance",
    cos_lr=True,            # cosine learning rate
    close_mosaic=10,        # Disable mosaic augmentation last 10 epochs
)
```

### 2.3 Training Monitoring (Kilo Agent Integration)
The kilo orchestrator coordinates training across edge agents:

```
┌─────────────────────────────────────────────────────────────┐
│  Kilo Server (port 8934)                                    │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐           │
│  │ training-coordinator │  │ edge-trainer-1 │  │ edge-trainer-2 │           │
│  │ (primary)   │  │ (subagent)   │  │ (subagent)   │           │
│  └────┬────────┘  └────┬────────┘  └────┬────────┘           │
│       │                  │                  │                 │
│  ──▶│ Start training job │ │ Run on GPU 1 │ │ Run on GPU 2 │           │
│  ◀─│ Report metrics │ │ Send checkpoint │ │ Send checkpoint │           │
│       │                  │ │ to kilo server │ │ to kilo server │           │
└─────────────────────────────────────────────────────────────┘
```

### 2.4 Track Training Metrics
Key metrics recorded and sent to kilo:
- `train/loss` - Cross-entropy loss
- `val/loss` - Validation loss  
- `val/precision` - Precision at IoU=0.5
- `val/recall` - Recall at IoU=0.5
- `val/mAP50` - Mean Average Precision at IoU=0.5
- `val/mAP50:95` - mAP at IoU 0.5:0.95
- `lr/loss` - Learning rate

---

## Phase 3: Model Evaluation & Selection ✅

### 3.1 Evaluate Model Performance
```python
from ultralytics import YOLO

# Load trained model
model = YOLO("runs/train/yolov8n-surveillance/weights/best.pt")

# Evaluate on test split
metrics = model.val(data="dataset/data.yaml", split="test")

# Print results
print(f"mAP50: {metrics.box.map50:.3f}")
print(f"mAP50:95: {metrics.box.map50_95:.3f}")
print(f"Precision: {metrics.box.p:.3f}")
print(f"Recall: {metrics.box.r:.3f}")
```

### 3.2 Acceptance Thresholds
| Metric | Minimum | Target |
|--------|---------|--------|
| mAP50 | 0.70 | 0.85 |
| mAP50:95 | 0.45 | 0.70 |
| Precision | 0.75 | 0.90 |
| Recall | 0.70 | 0.90 |
| Inference FPS (on edge GPU) | 15 | 30 |

### 3.3 Model Selection Criteria
Model is accepted if:
- mAP50 >= 0.70 AND
- Inference FPS >= 15 on target edge hardware AND
- False positive rate <= 35% (confidence threshold)

---

## Phase 4: Model Export & Edge Deployment 📤

### 4.1 Export to ONNX
```python
from ultralytics import YOLO

# Export best.pt to ONNX
model = YOLO("runs/train/yolov8n-surveillance/weights/best.pt")
model.export(format="onnx", opset=12, simplify=True)

# Output: runs/train/yolov8n-surveillance/weights/best.onnx
```

### 4.2 Convert to TensorRT (NVIDIA Jetson Orin)
```bash
# Using TensorRT Python API
python3 << 'PYEOF'
import tensorrt as trt
import os

onnx_path = "best.onnx"
engine_path = "best.engine"

with trt.Builder(logger=trt.Logger()) as builder:
    with builder.create_network(flags=1 << int(trt.NetworkDefinitionCreationFlag.kSTRICT)) as network:
        with trt.OnnxParser(network, logger) as parser:
            with open(onnx_path, 'rb') as f:
                if not parser.parse(f.read()):
                    raise RuntimeError("Failed to parse ONNX file")
                
                builder.max_batch_size = 1
                builder.max_workspace_size = 1 << 25
                
                config = builder.create_builder_config()
                config.set_flag(trt.BuilderFlag.FP16)
                
                engine = builder.build_engine(network, config)
                
                with open(engine_path, 'wb') as f:
                    f.write(engine.serialize())
PYEOF
```

### 4.3 Deploy to Edge Agents (Kilo-Coordinated)
```bash
# Edge agent 1: Copy model to edge device
scp best.engine user@edge-agent-1:/opt/nim/models/

# Edge agent 2: Copy model to edge device  
scp best.engine user@edge-agent-2:/opt/nim/models/

# Register with kilo orchestrator
kilo agent send --agent edge-trainer-1 "MODEL_REGISTERED:best.engine"
kilo agent send --agent edge-trainer-2 "MODEL_REGISTERED:best.engine"
```

---

## Phase 5: Edge Inference & Alerting 🔔

### 5.1 Run Inference on Edge
```bash
# On edge agent with TensorRT engine
python3 << 'PYEOF'
import cv2
import numpy as np
import trt
import sys
sys.path.insert(0, '/opt/nim/models')

# Load TRT engine
with open("/opt/nim/models/best.engine", "rb") as f:
    engine_data = f.read()

# Create Python exec context
# (simplified - use trt.Runtime + engine + context)

# Process video frame
cap = cv2.VideoCapture(0)
while cap.isOpened():
    ret, frame = cap.read()
    if not ret:
        break
    
    # Preprocess
    img = cv2.resize(frame, (640, 640))
    img = img[:, :, ::-1].transpose(2, 0, 1)  # BGR to RGB, HWC to CHW
    img = np.ascontiguousarray(img, dtype=np.float32) / 255.0
    img = img.reshape(1, 3, 640, 640)
    
    # Run inference
    with trt.Runtime(TRT_LOGGER) as runtime:
        engine = runtime.deserialize_cuda_engine(engine_data)
        context = engine.create_execution_context()
        
        # Allocate buffers
        inputs, outputs, bindings, stream = allocate_buffers(engine)
        
        # Set input
        [outputs[i].host for i in range(engine.num_io_tensors)][0] = inference(img, context, bindings, stream)
        
        # Post-process
        results = non_max_suppression(
            output_tensor,
            conf_thres=0.35,      # 35% confidence threshold
            iou_thres=0.45,
            classes=[0, 1, 2],   # person, weapon classes
            agnostic=False
        )
        
        # Draw detections
        annotated_frame = annotate_frame(frame, results)
        
        # Send alarms if confidence > 35%
        if results[0].conf.max() > 0.35:
            send_alarm(results[0])
    
    if cv2.waitKey(1) & 0xFF == ord('q'):
        break

cap.release()
cv2.destroyAllWindows()
PYEOF
```

### 5.2 35% Confidence Threshold Logic
```
IF confidence > 35%:
    │
    ├── ↓ ALARM TRIGGERED
    │   ├── Screenshot/wireframe captured
    │   ├── Sent to: WhatsApp / Telegram / Discord / admin endpoint
    │   ├── JSON payload exported with Merkle Mountain Tree hash
    │   └── Event logged in kilo orchestrator
    │
ELSE (confidence <= 35%):
    │
    ├── ↓ SNIPPED - event discarded
    │   └── No alert sent, no screenshot
    │
    └── ↓ Dashboard shows: "SNIPPED — below 35%"
```

### 5.3 Alert Payload Structure
```json
{
  "event_id": "surv-20261113-001",
  "timestamp": "2026-11-13T22:30:45Z",
  "source": "edge-agent-1",
  "object": "weapon",
  "weapon_type": "knife",
  "confidence": 0.82,
  "snipped": false,
  "thumbnail": "/opt/nim/screenshots/frame_001.jpg",
  "wireframe": true,
  "alerts_sent": ["whatsapp", "telegram"],
  "merkle_root": "a1b2c3d4e5f6...",
  "kilo_session": "d233db34..."
}
```

---

## Phase 6: Kilo Orchestrator Integration 🔄

### 6.1 Training Job Workflow
```bash
# 1. Orchestrator starts training job
kilo agent send --agent training-coordinator \
  "TRAINING_START:data=cctv-80,epochs=50,model=yolov8n"

# 2. Edge agents report progress
kilo agent send --agent edge-trainer-1 \
  "TRAINING_PROGRESS:epoch=25,loss=0.45,mAP50=0.72"

# 3. Orchestrator monitors completion
kilo agent send --agent training-coordinator \
  "TRAINING_COMPLETE:model=best.pt,mAP50=0.78"

# 4. Export and deploy
kilo agent send --agent training-coordinator \
  "EXPORT_MODEL:format=onnx,path=runs/train/yolov8n-surveillance/weights/best.onnx"

# 5. Edge agents deploy
kilo agent send --agent edge-trainer-1 "DEPLOY_MODEL:engine=best.engine,edge=1"
kilo agent send --agent edge-trainer-2 "DEPLOY_MODEL:engine=best.engine,edge=2"
```

### 6.2 Dashboard Integration
The SurveillanceDashboard component displays:
- Training progress (loss, mAP50 over epochs)
- Model status (deployed / pending / failed)
- Edge agent status (online / offline / warning)
- Live event stream (confidence thresholds, alarms snapped)
- Merkle Mountain Tree hashes for event integrity
- Alert delivery status (WhatsApp/Tg/Delivered/Failed)

---

## Phase 7: Operation & Maintenance 🔧

### 7.1 Retraining Triggers
Retrain when:
- mAP50 drops below 0.70 on validation set
- New object classes need detection (weapons, vehicles, humans)
- Drift detected in surveillance conditions (lighting, camera angles)
- Security updates require model patching

### 7.2 Model Versioning
```
kilo/models/
├── yolov8n-surveillance/
│   ├── best.pt              # PyTorch model
│   ├── best.onnx            # ONNX export
│   ├── best.engine          # TensorRT engine (Jetson)
│   ├── data.yaml            # Dataset config
│   ├── training_metrics.json
│   ├── merkle_tree_root.txt
│   └── version.json         {"version": "v1.0", "trained": "2026-11-13", "mAP50": 0.78}
```

### 7.3 Continuous Learning Pipeline
```
┌──────────────────────────────────────────────────────────────┐
│  New Labeled Data ──► Dataset Update ──► Retrain Model ──►   │
│         │                      │                    │           │
│         ▼                      ▼                    ▼           │
│   Kilo Agent  ──► Orchestrator ──► Edge Agents ──► Dashboard │
│         │                      │                    │           │
│   (coordination)  │        (training)     │ (inference) │
│                                                                 │
└──────────────────────────────────────────────────────────────┘
```

---

## Quick Start Checklist

### ✅ Prerequisites
- [ ] Kilo server running on port 8934
- [ ] 2+ edge agents configured (edge-trainer-1, edge-trainer-2)
- [ ] Surveillance dashboard accessible at `#/surveillance`
- [ ] NVIDIA GPU for training (or Google Colab Pro)
- [ ] Hugging Face account for dataset downloads

### 🚀 1-Day Training Sprint
```bash
# Day 1: Dataset prep (2 hours)
huggingface-cli download ourafla/cctv-80 --repo-type dataset
# Organize into /path/to/dataset/ structure
# Create data.yaml

# Day 2: Train model (4 hours)
python train.py --data data.yaml --epochs 50 --imgsz 640
# Monitor with: kilo agent list

# Day 3: Export & deploy (3 hours)
python export.py --weights best.pt --format onnx
# Deploy to edge agents via kilo
kilo agent send --agent edge-trainer-1 "DEPLOY_MODEL"

# Day 4: Validate (2 hours)
# Run on edge, verify 35% confidence threshold
# Check dashboard at #/surveillance

# Day 5: Monitor & iterate (ongoing)
# Dashboard shows live events, alarms, metrics
```

### 📊 Expected Timeline
| Milestone | Timeframe | Success Criteria |
|-----------|-----------|------------------|
| Dataset acquisition | 0.5 days | Dataset downloaded, annotated, data.yaml valid |
| First training run | 2 days | Model trains without errors, loss converges |
| mAP50 >= 0.70 | 3-5 days | Model meets minimum accuracy |
| Edge deployment | 1 day | TensorRT engine runs on both edge agents |
| 35% confidence threshold | 1 day | Alarms trigger correctly, snipped events discarded |
| Full pipeline operational | 1 week | End-to-end: dataset → model → edge → dashboard |

---

## 🎯 Kilo Agent Roles

| Agent | Role | Key Commands |
|-------|------|--------------|
| **training-coordinator** | Orchestrates ML training workflows | `TRAINING_START`, `TRAINING_PROGRESS`, `TRAINING_COMPLETE` |
| **edge-trainer-1** | Edge agent 1 - training & inference | `DEPLOY_MODEL`, `RUN_INFERENCE`, `REPORT_METRICS` |
| **edge-trainer-2** | Edge agent 2 - parallel processing | Same as edge-trainer-1 |
| **orchestrator** | Primary agent, overall coordination | Manages agent lifecycle, persistence |

---

## 📈 Performance Targets for Surveillance Use Case

| Metric | Minimum Acceptable | Target Production |
|--------|-------------------|-------------------|
| **mAP50** | 0.70 | 0.85+ |
| **mAP50:95** | 0.45 | 0.70+ |
| **Inference FPS** (Jetson Orin) | 15 FPS | 30+ FPS |
| **Confidence Threshold** | ≤ 35% FPR | 35% exactly (tuned) |
| **Alarm Latency** | < 5 seconds | < 2 seconds |
| **Merkle Tree Integrity** | 100% verification | 100% verification |
| **Edge Memory Footprint** | < 2GB VRAM | < 1GB VRAM (optimized) |

---

## 🚨 Security & Compliance

### Data Privacy
- Never transmit raw video frames off-edge without encryption
- Snapshots/anonymized before sending to alert endpoints
- Merkle hashes ensure event integrity without exposing PII

### Model Ethics
- Validate on local dataset before deployment
- Test for false positives on benign objects (bags, boxes, clothing)
- Regular bias audits on object classes (person, vehicle, weapon)
- Retrain when model drift detected

### Regulatory Compliance
- GDPR: Anonymize faces, blur identifying features
- CCPA: Opt-out mechanisms for continuous monitoring
- Audit trail: All events logged with Merkle root hash