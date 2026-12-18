/**
 * Datos de las escenas 3D (sin three.js): grafos para las lecciones y el mapa de
 * plataforma del Playground. Son también la fuente del texto alternativo y del
 * diagrama SVG de reserva cuando no hay WebGL.
 */
import type { Locale } from "../i18n/config";
import type { ScenarioCategory } from "../playground/domain/types";

export type GraphTone = "bronze" | "silver" | "gold" | "info" | "success" | "secondary" | "accent" | "muted";
export type GraphNode = { id: string; x: number; y: number; z: number; size: number; tone: GraphTone; label: Record<Locale, string> };
export type SceneGraph = { nodes: GraphNode[]; edges: [string, string][] };
export type ScenePreset = "medallion" | "compute" | "delta-log" | "streaming" | "unity-catalog";

const node = (id: string, x: number, y: number, z: number, size: number, tone: GraphTone, es: string, en: string): GraphNode => ({ id, x, y, z, size, tone, label: { es, en } });

export const LESSON_GRAPHS: Record<ScenePreset, SceneGraph> = {
  medallion: {
    nodes: [
      node("sources", -3.2, 0, 0, 0.32, "muted", "Fuentes", "Sources"),
      node("bronze", -1.1, 0, 0, 0.42, "bronze", "Bronze", "Bronze"),
      node("silver", 1, 0, 0, 0.42, "silver", "Silver", "Silver"),
      node("gold", 3.1, 0, 0, 0.42, "gold", "Gold", "Gold"),
      node("bi", 4.3, 1.1, 0, 0.26, "info", "BI", "BI"),
      node("ml", 4.3, -1.1, 0, 0.26, "secondary", "ML", "ML"),
    ],
    edges: [["sources", "bronze"], ["bronze", "silver"], ["silver", "gold"], ["gold", "bi"], ["gold", "ml"]],
  },
  compute: {
    nodes: [
      node("driver", 0, 1.5, 0, 0.45, "accent", "Driver", "Driver"),
      node("w1", -2.4, -0.6, 0.8, 0.3, "info", "Executor 1", "Executor 1"),
      node("w2", -0.8, -0.9, -0.9, 0.3, "info", "Executor 2", "Executor 2"),
      node("w3", 0.8, -0.9, 0.9, 0.3, "info", "Executor 3", "Executor 3"),
      node("w4", 2.4, -0.6, -0.8, 0.3, "info", "Executor 4", "Executor 4"),
      node("storage", 0, -2.3, 0, 0.4, "muted", "Almacenamiento", "Storage"),
    ],
    edges: [["driver", "w1"], ["driver", "w2"], ["driver", "w3"], ["driver", "w4"], ["w1", "storage"], ["w2", "storage"], ["w3", "storage"], ["w4", "storage"], ["w1", "w2"], ["w3", "w4"]],
  },
  "delta-log": {
    nodes: [
      node("v0", -3.6, -0.4, 0, 0.26, "muted", "v0 · CREATE", "v0 · CREATE"),
      node("v1", -2.2, -0.2, 0, 0.28, "bronze", "v1 · WRITE", "v1 · WRITE"),
      node("v2", -0.8, 0, 0, 0.3, "silver", "v2 · MERGE", "v2 · MERGE"),
      node("v3", 0.6, 0.2, 0, 0.3, "silver", "v3 · OPTIMIZE", "v3 · OPTIMIZE"),
      node("checkpoint", 2, 0.4, 0, 0.36, "gold", "Checkpoint", "Checkpoint"),
      node("reader", 3.6, -0.8, 0, 0.3, "info", "Lector (time travel)", "Reader (time travel)"),
    ],
    edges: [["v0", "v1"], ["v1", "v2"], ["v2", "v3"], ["v3", "checkpoint"], ["checkpoint", "reader"], ["v1", "reader"]],
  },
  streaming: {
    nodes: [
      node("producer", -3.6, 0.4, 0, 0.3, "muted", "Productores", "Producers"),
      node("broker", -1.6, 0, 0, 0.42, "secondary", "Kafka / cola", "Kafka / queue"),
      node("stream", 0.6, 0, 0, 0.42, "accent", "Structured Streaming", "Structured Streaming"),
      node("state", 0.6, -1.7, 0, 0.3, "info", "Estado + watermark", "State + watermark"),
      node("checkpoint", 0.6, 1.7, 0, 0.26, "muted", "Checkpoint", "Checkpoint"),
      node("sink", 3, 0, 0, 0.4, "gold", "Tabla Delta", "Delta table"),
    ],
    edges: [["producer", "broker"], ["broker", "stream"], ["stream", "state"], ["stream", "checkpoint"], ["stream", "sink"]],
  },
  "unity-catalog": {
    nodes: [
      node("metastore", 0, 2, 0, 0.45, "accent", "Metastore", "Metastore"),
      node("catalog-a", -1.8, 0.6, 0, 0.34, "info", "Catálogo prod", "prod catalog"),
      node("catalog-b", 1.8, 0.6, 0, 0.34, "info", "Catálogo dev", "dev catalog"),
      node("schema-a", -2.6, -0.8, 0, 0.28, "secondary", "Esquema ventas", "sales schema"),
      node("schema-b", -1, -0.8, 0, 0.28, "secondary", "Esquema finanzas", "finance schema"),
      node("table", -2.6, -2.1, 0, 0.24, "gold", "Tabla + linaje", "Table + lineage"),
      node("grant", 0.8, -2.1, 0, 0.24, "success", "GRANT a grupos", "GRANT to groups"),
    ],
    edges: [["metastore", "catalog-a"], ["metastore", "catalog-b"], ["catalog-a", "schema-a"], ["catalog-a", "schema-b"], ["schema-a", "table"], ["schema-b", "grant"]],
  },
};

export const PRESET_COPY: Record<ScenePreset, Record<Locale, { title: string; description: string }>> = {
  medallion: {
    es: { title: "Flujo medallion", description: "Los registros entran en Bronze sin perder nada, se limpian en Silver y se agregan en Gold para BI y ML." },
    en: { title: "Medallion flow", description: "Records land in Bronze without loss, are cleaned in Silver and aggregated in Gold for BI and ML." },
  },
  compute: {
    es: { title: "Driver y executors", description: "El driver planifica tareas que los executors ejecutan en paralelo leyendo del almacenamiento; el shuffle cruza datos entre executors." },
    en: { title: "Driver and executors", description: "The driver schedules tasks that executors run in parallel reading from storage; shuffles move data between executors." },
  },
  "delta-log": {
    es: { title: "Transaction log de Delta", description: "Cada commit añade una versión al log; los checkpoints resumen el estado y los lectores pueden viajar a versiones anteriores." },
    en: { title: "Delta transaction log", description: "Each commit appends a version to the log; checkpoints summarize state and readers can travel back to earlier versions." },
  },
  streaming: {
    es: { title: "Pipeline de streaming", description: "Los eventos pasan por el bus a Structured Streaming, que guarda progreso en el checkpoint y estado con watermark antes de escribir en Delta." },
    en: { title: "Streaming pipeline", description: "Events flow through the bus into Structured Streaming, which stores progress in the checkpoint and state with a watermark before writing to Delta." },
  },
  "unity-catalog": {
    es: { title: "Jerarquía de Unity Catalog", description: "Metastore, catálogos, esquemas y tablas forman el espacio de nombres; los permisos y el linaje se gobiernan en cada nivel." },
    en: { title: "Unity Catalog hierarchy", description: "Metastore, catalogs, schemas and tables form the namespace; permissions and lineage are governed at every level." },
  },
};

const MODULE_PRESETS: Record<string, ScenePreset> = {
  m01: "medallion", m07: "medallion", m18: "medallion", m22: "medallion",
  m02: "compute", m05: "compute", m23: "compute", m25: "compute",
  m06: "delta-log", m24: "delta-log",
  m13: "streaming", m14: "streaming", m15: "streaming", m16: "streaming", m17: "streaming",
  m11: "unity-catalog", m30: "unity-catalog", m31: "unity-catalog",
};

export function sceneForModule(moduleId: string): ScenePreset | null {
  return Object.hasOwn(MODULE_PRESETS, moduleId) ? MODULE_PRESETS[moduleId] : null;
}

export function sceneForLesson(lessonId: string): ScenePreset | null {
  return sceneForModule(lessonId.split("-")[0] ?? "");
}

/* Mapa de plataforma del Playground */
export type PlatformNode = "sources" | "ingest" | "bronze" | "silver" | "gold" | "serving" | "orchestrator" | "catalog" | "compute";

export const PLATFORM_GRAPH: SceneGraph = {
  nodes: [
    node("sources", -4.2, 0, 0, 0.3, "muted", "Fuentes", "Sources"),
    node("ingest", -2.6, 0, 0, 0.34, "secondary", "Ingesta", "Ingestion"),
    node("bronze", -1, 0, 0, 0.36, "bronze", "Bronze", "Bronze"),
    node("silver", 0.6, 0, 0, 0.36, "silver", "Silver", "Silver"),
    node("gold", 2.2, 0, 0, 0.36, "gold", "Gold", "Gold"),
    node("serving", 3.8, 0, 0, 0.32, "info", "Consumo", "Serving"),
    node("orchestrator", -0.2, 1.9, 0, 0.3, "secondary", "Orquestador", "Orchestrator"),
    node("catalog", 1.4, -1.9, 0, 0.3, "success", "Unity Catalog", "Unity Catalog"),
    node("compute", -1.8, -1.9, 0, 0.3, "info", "Compute", "Compute"),
  ],
  edges: [
    ["sources", "ingest"], ["ingest", "bronze"], ["bronze", "silver"], ["silver", "gold"], ["gold", "serving"],
    ["orchestrator", "ingest"], ["orchestrator", "silver"], ["orchestrator", "gold"],
    ["catalog", "silver"], ["catalog", "gold"], ["compute", "bronze"], ["compute", "silver"],
  ],
};

const CATEGORY_NODES: Record<ScenarioCategory, PlatformNode> = {
  ingestion: "ingest",
  streaming: "ingest",
  cdc: "silver",
  delta: "silver",
  quality: "silver",
  performance: "compute",
  finops: "compute",
  governance: "catalog",
  orchestration: "orchestrator",
};

export function hotNodeFor(category: ScenarioCategory): PlatformNode {
  return CATEGORY_NODES[category];
}
