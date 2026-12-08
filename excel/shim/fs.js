// The worker reads one bundled file.
import rates from "../../worker/template/fill-rates.json";

export const readFileSync = () => JSON.stringify(rates);
