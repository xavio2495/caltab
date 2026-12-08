// Streams each custom function: re-evaluated after every refresh.
import { functions, NotAvailable } from "./functions.ts";
import type { session } from "./session.ts";

export function register(custom: any, live: ReturnType<typeof session>) {
  for (const [name, fn] of Object.entries(functions(live.get))) {
    custom.associate(name, (...args: any[]) => {
      const invocation = args.pop();
      const emit = () => {
        try {
          invocation.setResult((fn as (...a: any[]) => unknown)(...args));
        } catch (e) {
          if (!(e instanceof NotAvailable)) console.error(e);
          invocation.setResult(new custom.Error(custom.ErrorCode.notAvailable, (e as Error).message));
        }
      };
      invocation.onCanceled = live.subscribe(emit);
      emit();
    });
  }
}
