// KARIEGA · registry seeding — the multi-tenant model registry first boot
import { db } from '@/lib/db'

const SEED_MODELS = [
  {
    modelId: 'yolov8n-surveillance', name: 'YOLOv8n Surveillance', version: 1, taskType: 'detection',
    framework: 'ultralytics 8.3.77', params: '11.2M', artifact: 'best.onnx',
    metrics: JSON.stringify({ mAP50: 0.847, precision: 0.891, recall: 0.913, fpRate: 0.017, latencyMs: 12.8 }),
    baseline: JSON.stringify({ mAP50: 0.847 }),
    driftScore: 0.046, driftTrend: '[]', status: 'deployed',
    sites: 'SITE-STN-01,SITE-STS-02,SITE-AL-03,SITE-DMA-04',
  },
  {
    modelId: 'sentinel-detect-v2', name: 'Sentinel Detect v2', version: 2, taskType: 'detection',
    framework: 'torch 2.4', params: '12M', artifact: 'sentinel_v2.pt',
    metrics: JSON.stringify({ mAP50: 0.792, precision: 0.841, recall: 0.878, fpRate: 0.031, latencyMs: 21.4 }),
    baseline: JSON.stringify({ mAP50: 0.792 }),
    driftScore: 0.011, driftTrend: '[]', status: 'deployed',
    sites: 'SITE-STN-01',
  },
  {
    modelId: 'oracle-vlm-7b', name: 'Oracle VLM 7B', version: 1, taskType: 'vlm',
    framework: 'transformers 4.44', params: '7B', artifact: 'oracle_vlm_7b.safetensors',
    metrics: JSON.stringify({ captionAccuracy: 0.88, hallucinationRate: 0.06, latencyMs: 340 }),
    baseline: JSON.stringify({ captionAccuracy: 0.88 }),
    driftScore: 0, driftTrend: '[]', status: 'deployed',
    sites: 'SITE-STS-02',
  },
  {
    modelId: 'pipeline-forecast', name: 'Pipeline Forecast', version: 1, taskType: 'forecasting',
    framework: 'torch 2.4', params: '340K', artifact: 'forecast_v1.pt',
    metrics: JSON.stringify({ mae: 0.041, mape: 3.2, horizonSteps: 200 }),
    baseline: JSON.stringify({ mae: 0.041 }),
    driftScore: 0.028, driftTrend: '[]', status: 'registered',
    sites: 'SITE-DMA-04',
  },
  {
    modelId: 'hb-mk2-particle', name: 'HBK Mk-II Particle Filter', version: 2, taskType: 'forecasting',
    framework: 'numpy 1.26', params: '5K particles', artifact: 'hbk_mk2.py',
    metrics: JSON.stringify({ localizationM: 500, fpr: 0.05, evidenceCheckMs: 0.8 }),
    baseline: JSON.stringify({ localizationM: 500 }),
    driftScore: 0, driftTrend: '[]', status: 'registered',
    sites: 'SITE-DMA-04',
  },
]

/** Seed the registry on first boot. Idempotent. */
export async function seedRegistryIfEmpty(): Promise<number> {
  const count = await db.modelVersion.count()
  if (count === 0) {
    await db.modelVersion.createMany({ data: SEED_MODELS })
    return SEED_MODELS.length
  }
  return count
}
