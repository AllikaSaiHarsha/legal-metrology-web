export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Detection {
  label: string;
  status: "Passed" | "Failed" | "Pending" | string;
  category?: "Manufacture Date" | "Expire Date" | "Consumer Info" | "MRP" | "Net Weight" | string;
  box: BoundingBox;
  estimated_font_size_mm?: number;
  panelLabel?: string;
  panelIndex?: number;
}

export interface AnalysisResult {
  filename: string;
  original_width: number;
  original_height: number;
  detections: Detection[];
  image_url?: string;
  product_name?: string;
  manufacturer?: string;
  panelLabel?: string;
  panelIndex?: number;
}

// Legacy callers use an authenticated same-origin route in development.
// Production scans always use the durable v2 inspection flow.
/**
 * Upload and analyze a product package image using the Python FastAPI OCR & Rule Engine.
 */
export async function analyzePackageImage(imageFile: File, packageHeightCm?: number): Promise<AnalysisResult> {
  if (process.env.NODE_ENV !== "development") throw new Error("Use the Rounds scanner for authenticated uploads.");
  const formData = new FormData();
  formData.append("file", imageFile);
  if (packageHeightCm) {
    formData.append("package_height_cm", packageHeightCm.toString());
  }

  const response = await fetch("/api/v2/dev-analyze", {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    let errorDetail = `HTTP ${response.status}: ${response.statusText}`;
    try {
      const errJson = await response.json();
      if (errJson.detail) {
        errorDetail = typeof errJson.detail === "string" ? errJson.detail : JSON.stringify(errJson.detail);
      }
    } catch {
      // ignore json parse error
    }
    throw new Error(errorDetail);
  }

  return response.json();
}

/**
 * Check whether the FastAPI backend is running and reachable.
 */
export async function checkBackendHealth(): Promise<boolean> {
  try {
    const health = await fetch("/api/v2/vision-health", { cache: "no-store", signal: AbortSignal.timeout(8000) });
    return health.ok && (await health.json()).available === true;
  } catch {
    return false;
  }
}
