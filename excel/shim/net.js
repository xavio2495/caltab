// The add-in has no calendar, so nothing here is ever followed.
const none = () => {
  throw new Error("not available in the add-in");
};
export const lookup = none;
export const request = none;
export const BlockList = none;
