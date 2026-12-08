// Streams each custom function: re-evaluated after every refresh.
import { functions, NotAvailable } from "./functions.ts";
import type { session } from "./session.ts";

export function register(custom: any, live: ReturnType<typeof session>) {
  for (const [name, fn] of Object.entries(functions(live.get, Date.now, live.market))) {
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
      const unsubscribe = live.subscribe(emit);
      const unwatch = name === "PM" ? live.watch(args[0]) : null;
      invocation.onCanceled = () => {
        unsubscribe();
        unwatch?.();
      };
      emit();
    });
  }
}
