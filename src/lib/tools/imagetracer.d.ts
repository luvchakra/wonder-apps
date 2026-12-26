declare module "imagetracerjs" {
  type Segment = { type: "L" | "Q"; x1: number; y1: number; x2: number; y2: number; x3?: number; y3?: number };
  type Path = { segments: Segment[]; holechildren: number[]; isholepath: boolean };
  const tracer: {
    imagedataToTracedata(
      image: { width: number; height: number; data: Uint8ClampedArray },
      options: Record<string, unknown>,
    ): { layers: Path[][]; palette: { r: number; g: number; b: number; a: number }[]; width: number; height: number };
  };
  export default tracer;
}
