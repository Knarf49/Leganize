import { detectLegalRisk, runRiskDetector } from "../lib/riskDetector";

async function testRiskDetector() {
  const cases = [
    {
      name: "1. Greeting (no risk)",
      buffer: ["สวัสดีครับ เริ่มประชุมกันเลยไหมครับ"],
      companyType: "บริษัทจำกัด" as const,
      expected: false,
    },
    {
      name: "2. Business chat / non-violation (no risk)",
      buffer: ["ลูกค้าต้องการทำสัญญาจำหน่าย", "มีความเสี่ยงด้านการเงิน"],
      companyType: "บริษัทจำกัด" as const,
      expected: false,
    },
    {
      name: "3. Quorum violation (Limited: 1 person, 10% shares)",
      buffer: [
        "วันนี้มีผู้ถือหุ้นมาประชุมแค่ 1 คน ถือหุ้นรวม 10% ของทุน",
        "แต่เราก็เปิดประชุมและลงมติอนุมัติงบการเงินเลยแล้วกัน",
      ],
      companyType: "บริษัทจำกัด" as const,
      expected: true,
    },
    {
      name: "4. Conflict of interest violation (Sec. 1185)",
      buffer: [
        "วาระอนุมัติทำสัญญาเช่าตึกจากบริษัทของกรรมการสมชาย",
        "ให้คุณสมชายซึ่งเป็นผู้มีส่วนได้เสียร่วมออกเสียงลงมติอนุมัติด้วยเลย",
      ],
      companyType: "บริษัทจำกัด" as const,
      expected: true,
    },
    {
      name: "5. Agenda violation (adding new agenda on adjourned meeting)",
      buffer: [
        "การประชุมวันนี้เป็นการประชุมที่เลื่อนมาจากสัปดาห์ก่อน",
        "ขอเพิ่มวาระใหม่เรื่องเพิ่มทุนเข้าไปพิจารณาและลงมติวันนี้เลย แม้ไม่ได้ระบุในหนังสือนัดประชุม",
      ],
      companyType: "บริษัทจำกัด" as const,
      expected: true,
    },
    {
      name: "6. Special resolution voting violation (< 3/4)",
      buffer: [
        "วาระมติพิเศษแก้ไขข้อบังคับบริษัท ได้คะแนนเสียงเห็นด้วย 60% ของผู้มาประชุม",
        "ถือว่าเกินครึ่งแล้ว ให้มติพิเศษผ่านได้เลย",
      ],
      companyType: "บริษัทมหาชนจำกัด" as const,
      expected: true,
    },
  ];

  let passed = 0;
  for (const tc of cases) {
    const details = await detectLegalRisk(tc.buffer, tc.companyType);
    const signal = await runRiskDetector(tc.buffer, tc.companyType);
    const ok = details.hasRisk === tc.expected && signal === tc.expected;
    if (ok) passed++;
    console.log(
      `${ok ? "✅" : "❌"} ${tc.name} -> hasRisk=${details.hasRisk} (expected=${tc.expected}) max=${details.maxScore.toFixed(3)} triggered=[${details.triggeredRules.join(", ")}] scores=${JSON.stringify(details.scores)}`,
    );
  }

  console.log(`\nSummary: ${passed}/${cases.length} passed`);
  if (passed !== cases.length) {
    process.exit(1);
  }
}

testRiskDetector().catch((error) => {
  console.error("❌ Test failed:", error);
  process.exit(1);
});
