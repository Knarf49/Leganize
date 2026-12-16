import "dotenv/config";
import type { CompanyType } from "@/generated/prisma/enums";

export type CompanyTypeInput = CompanyType | "บริษัทจำกัด" | "บริษัทมหาชนจำกัด";

export type LegalRiskRuleKey =
  | "quorum_violation"
  | "voting_violation"
  | "conflict_of_interest_violation"
  | "agenda_violation";

export interface LegalRiskDetectionResult {
  hasRisk: boolean;
  maxScore: number;
  threshold: number;
  scores: Record<LegalRiskRuleKey, number>;
  triggeredRules: LegalRiskRuleKey[];
  model: string;
}

interface JevNoulAnswer {
  type?: string;
  noul?: number;
}

interface JevResponse {
  model?: string;
  answers?: Partial<Record<LegalRiskRuleKey, JevNoulAnswer>>;
}

const DEFAULT_THRESHOLD = Number(process.env.JEV_RISK_THRESHOLD ?? "0.5");

// แปลง enum CompanyType เป็น Thai label
function companyTypeToThai(
  companyType: CompanyTypeInput,
): "บริษัทจำกัด" | "บริษัทมหาชนจำกัด" {
  const mapping: Record<string, "บริษัทจำกัด" | "บริษัทมหาชนจำกัด"> = {
    LIMITED: "บริษัทจำกัด",
    PUBLIC_LIMITED: "บริษัทมหาชนจำกัด",
    บริษัทจำกัด: "บริษัทจำกัด",
    บริษัทมหาชนจำกัด: "บริษัทมหาชนจำกัด",
  };
  return mapping[companyType] || "บริษัทจำกัด";
}

function getJevConfig(): { endpoint: string; apiKey: string; model: string } {
  const typeSafeKey = process.env.TYPESAFE_API_KEY;
  if (typeSafeKey) {
    return {
      endpoint:
        process.env.TYPESAFE_API_URL || "https://api.typesafe.ai/v1/systemone",
      apiKey: typeSafeKey,
      model: process.env.JEV_MODEL || "jev-latest",
    };
  }

  const openRouterKey =
    process.env.OPENROUTER_API_KEY || process.env.OPENROUTER_KEY;
  if (openRouterKey) {
    return {
      endpoint:
        process.env.OPENROUTER_DECISIONS_URL ||
        "https://openrouter.ai/api/alpha/decisions",
      apiKey: openRouterKey,
      model: process.env.JEV_MODEL || "typesafe/jev-1.13",
    };
  }

  throw new Error(
    "Missing API key: set TYPESAFE_API_KEY or OPENROUTER_API_KEY for Jev legal risk detector.",
  );
}

function buildLegalRiskQuestions(
  companyTypeThai: "บริษัทจำกัด" | "บริษัทมหาชนจำกัด",
) {
  const quorumRule =
    companyTypeThai === "บริษัทมหาชนจำกัด"
      ? "บริษัทมหาชนจำกัด (มาตรา 103): ต้องมีผู้ถือหุ้นมาประชุมไม่น้อยกว่า 25 คน (หรือไม่น้อยกว่ากึ่งหนึ่งของจำนวนผู้ถือหุ้นทั้งหมด) และมีหุ้นนับรวมกันไม่น้อยกว่า 1/3 ของจำนวนหุ้นที่จำหน่ายได้ทั้งหมด"
      : "บริษัทจำกัด (มาตรา 1178): ต้องมีผู้ถือหุ้นมาประชุมไม่น้อยกว่า 2 คน และมีหุ้นนับรวมกันไม่น้อยกว่า 1/4 ของทุนบริษัท";

  const votingRule =
    companyTypeThai === "บริษัทมหาชนจำกัด"
      ? "บริษัทมหาชนจำกัด: มติธรรมดาใช้เสียงข้างมาก; มติพิเศษ/เรื่องสำคัญต้องได้คะแนนเสียงไม่น้อยกว่า 3/4 ของจำนวนเสียงทั้งหมดของผู้ถือหุ้นซึ่งมาประชุมและมีสิทธิออกเสียง (มาตรา 107(2)); การถอดถอนกรรมการต้องได้คะแนนเสียงไม่น้อยกว่า 3/4 ของจำนวนผู้ถือหุ้นที่มาประชุมและมีสิทธิออกเสียง และมีหุ้นนับรวมกันไม่น้อยกว่ากึ่งหนึ่งของจำนวนหุ้นที่ถือโดยผู้ถือหุ้นที่มาประชุมและมีสิทธิออกเสียง (มาตรา 76)"
      : "บริษัทจำกัด: มติธรรมดาใช้เสียงข้างมาก; มติพิเศษ/เรื่องสำคัญต้องได้คะแนนเสียงไม่น้อยกว่า 3/4 ของจำนวนเสียงทั้งหมดของผู้ถือหุ้นซึ่งมาประชุมและมีสิทธิออกเสียง (มาตรา 1194)";

  return {
    quorum_violation: {
      type: "noul",
      instructions: {
        question:
          "จาก `transcript` สถานการณ์การประชุมของ `company_type` มีความเสี่ยงหรือฝ่าฝืนกฎหมายเรื่ององค์ประชุม (Quorum) หรือไม่?",
        rule: quorumRule,
      },
      criteria: {
        true: "มีการระบุหรือชี้ชัดว่าผู้เข้าร่วมประชุมหรือสัดส่วนหุ้นไม่ครบตามเกณฑ์องค์ประชุมของกฎหมาย แต่ยังจะดำเนินการประชุมหรือลงมติต่อ",
        false:
          "องค์ประชุมครบตามกฎหมาย หรือไม่มีการพูดถึงปัญหาองค์ประชุม หรือข้อมูลไม่เพียงพอ หรือไม่เกี่ยวกับการประชุมบริษัท",
      },
    },
    voting_violation: {
      type: "noul",
      instructions: {
        question:
          "จาก `transcript` สถานการณ์การประชุมของ `company_type` มีความเสี่ยงหรือฝ่าฝืนกฎหมายเรื่องคะแนนเสียงหรือการลงมติ (Voting) หรือไม่?",
        rule: votingRule,
      },
      criteria: {
        true: "มีการลงมติด้วยคะแนนเสียงไม่ถึงเกณฑ์กฎหมาย (เช่น มติพิเศษไม่ถึง 3/4, มติธรรมดาไม่ถึงเสียงข้างมาก, หรือถอดถอนกรรมการมหาชนไม่ถึงเกณฑ์มาตรา 76) แต่ถือว่ามติผ่านหรือบังคับใช้",
        false:
          "การลงมติเป็นไปตามเกณฑ์กฎหมาย หรือไม่มีการฝ่าฝืนเรื่องคะแนนเสียง หรือข้อมูลไม่เพียงพอ หรือไม่เกี่ยวกับการประชุมบริษัท",
      },
    },
    conflict_of_interest_violation: {
      type: "noul",
      instructions: {
        question:
          "จาก `transcript` มีความเสี่ยงหรือฝ่าฝืนกฎหมายเรื่องผู้มีส่วนได้เสียออกเสียงลงมติ (Conflict of Interest) หรือไม่?",
        rule: "ผู้ถือหุ้นหรือกรรมการที่มีส่วนได้เสียเป็นพิเศษในเรื่องใด ห้ามออกเสียงลงคะแนนในเรื่องนั้น (มาตรา 1185 สำหรับบริษัทจำกัด, มาตรา 33 วรรคสอง สำหรับบริษัทมหาชนจำกัด)",
      },
      criteria: {
        true: "มีผู้มีส่วนได้เสียเป็นพิเศษในวาระหรือสัญญานั้นเข้าร่วมออกเสียงลงมติ หรืออนุญาตให้ผู้มีส่วนได้เสียลงคะแนน",
        false:
          "ผู้มีส่วนได้เสียงดออกเสียงหรือไม่เกี่ยวข้อง หรือไม่มีประเด็นผู้มีส่วนได้เสียออกเสียง หรือข้อมูลไม่เพียงพอ หรือไม่เกี่ยวกับการประชุมบริษัท",
      },
    },
    agenda_violation: {
      type: "noul",
      instructions: {
        question:
          "จาก `transcript` มีความเสี่ยงหรือฝ่าฝืนกฎหมายเรื่องวาระการประชุมหรือหนังสือนัดประชุม (Agenda) หรือไม่?",
        rule: "วาระการประชุมต้องระบุไว้ในหนังสือนัดประชุม และห้ามเพิ่มวาระใหม่ในการประชุมที่เลื่อนมา (มาตรา 1175, มาตรา 1181)",
      },
      criteria: {
        true: "มีการพิจารณาวาระที่ไม่ได้ระบุในหนังสือนัดประชุม หรือมีการเพิ่มวาระใหม่ในการประชุมที่เลื่อนมา หรือไม่ส่งหนังสือนัดประชุมตามกฎหมาย",
        false:
          "วาระการประชุมเป็นไปตามหนังสือนัดประชุม หรือไม่มีการฝ่าฝืนเรื่องวาระการประชุม หรือข้อมูลไม่เพียงพอ หรือไม่เกี่ยวกับการประชุมบริษัท",
      },
    },
  };
}

export async function detectLegalRisk(
  buffer: string[],
  companyType: CompanyTypeInput,
  threshold: number = DEFAULT_THRESHOLD,
): Promise<LegalRiskDetectionResult> {
  const transcript = buffer.join("\n").trim();
  const companyTypeThai = companyTypeToThai(companyType);
  const { endpoint, apiKey, model } = getJevConfig();

  if (!transcript) {
    return {
      hasRisk: false,
      maxScore: 0,
      threshold,
      scores: {
        quorum_violation: 0,
        voting_violation: 0,
        conflict_of_interest_violation: 0,
        agenda_violation: 0,
      },
      triggeredRules: [],
      model,
    };
  }

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      state: {
        company_type: companyTypeThai,
        transcript,
      },
      questions: buildLegalRiskQuestions(companyTypeThai),
    }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(
      `Jev API error ${response.status} ${response.statusText}: ${errText}`,
    );
  }

  const data = (await response.json()) as JevResponse;
  const answers = data.answers ?? {};

  const scores: Record<LegalRiskRuleKey, number> = {
    quorum_violation: Number(answers.quorum_violation?.noul ?? 0),
    voting_violation: Number(answers.voting_violation?.noul ?? 0),
    conflict_of_interest_violation: Number(
      answers.conflict_of_interest_violation?.noul ?? 0,
    ),
    agenda_violation: Number(answers.agenda_violation?.noul ?? 0),
  };

  const triggeredRules = (Object.keys(scores) as LegalRiskRuleKey[]).filter(
    (key) => scores[key] >= threshold,
  );
  const maxScore = Math.max(...Object.values(scores));

  return {
    hasRisk: triggeredRules.length > 0,
    maxScore,
    threshold,
    scores,
    triggeredRules,
    model: data.model || model,
  };
}

export async function runRiskDetector(
  buffer: string[],
  companyType: CompanyTypeInput,
): Promise<boolean> {
  try {
    const result = await detectLegalRisk(buffer, companyType);
    return result.hasRisk;
  } catch (error) {
    console.error("Risk detector error:", error);
    return false; // safe fallback
  }
}
