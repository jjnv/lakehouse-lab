import { json, readJson } from "../../_shared";
import { LearningApiError } from "../../../enterprise/learning-service";
import { checkSqlChallenge } from "../../../sql-lab/check-service";
import { getServerSqlEngine } from "../../../sql-lab/server-engine";

export const dynamic = "force-dynamic";

/** Comprueba un reto del SQL Lab. Público y sin persistencia. */
export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const engine = await getServerSqlEngine();
    const result = checkSqlChallenge(body, engine);
    return json(result.body, { status: result.status });
  } catch (error) {
    if (error instanceof LearningApiError) {
      return json({ code: error.code, message: error.message, retryable: error.retryable }, { status: error.status });
    }
    return json({ code: "INTERNAL_ERROR", message: "No se pudo comprobar la consulta. Inténtalo de nuevo.", retryable: true }, { status: 500 });
  }
}
