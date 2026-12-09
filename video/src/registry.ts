// Scene id -> component. Each scene lives in its own file, owned by one person (timeline.ts).
import S_p1_hook from "./scenes/p1-hook";
import S_p2_problem from "./scenes/p2-problem";
import S_p3_meet from "./scenes/p3-meet";
import S_p4_how from "./scenes/p4-how";
import S_p5_where from "./scenes/p5-where";
import S_p6_trust from "./scenes/p6-trust";
import S_p7_solana from "./scenes/p7-solana";
import S_p8_proof from "./scenes/p8-proof";
import S_p9_cta from "./scenes/p9-cta";
import S_t1_open from "./scenes/t1-open";
import S_t2_arch from "./scenes/t2-arch";
import S_t3_order from "./scenes/t3-order";
import S_t4_hedge from "./scenes/t4-hedge";
import S_t5_keeper from "./scenes/t5-keeper";
import S_t6_mandate from "./scenes/t6-mandate";
import S_t7_mcp from "./scenes/t7-mcp";
import S_t8_hosted from "./scenes/t8-hosted";
import S_t9_proof from "./scenes/t9-proof";

export const SCENES: Record<string, React.FC> = {
  "p1-hook": S_p1_hook,
  "p2-problem": S_p2_problem,
  "p3-meet": S_p3_meet,
  "p4-how": S_p4_how,
  "p5-where": S_p5_where,
  "p6-trust": S_p6_trust,
  "p7-solana": S_p7_solana,
  "p8-proof": S_p8_proof,
  "p9-cta": S_p9_cta,
  "t1-open": S_t1_open,
  "t2-arch": S_t2_arch,
  "t3-order": S_t3_order,
  "t4-hedge": S_t4_hedge,
  "t5-keeper": S_t5_keeper,
  "t6-mandate": S_t6_mandate,
  "t7-mcp": S_t7_mcp,
  "t8-hosted": S_t8_hosted,
  "t9-proof": S_t9_proof,
};
