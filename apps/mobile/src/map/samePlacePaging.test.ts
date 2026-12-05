import { samePlaceDotWindow, samePlacePages } from "./samePlacePaging";

test("keeps the primary event first and the other events in start order", () => {
  const events = [{ id: "earliest" }, { id: "live" }, { id: "later" }];
  expect(samePlacePages(events, events[1]!).map(({ id }) => id)).toEqual(["live", "earliest", "later"]);
});

test.each([2, 5])("shows every dot for %i pages", (count) => {
  expect(samePlaceDotWindow(count, count - 1)).toEqual(
    Array.from({ length: count }, (_, index) => ({ index, small: false })),
  );
});

test("slides a five-dot window and shrinks edges with pages beyond them", () => {
  expect(samePlaceDotWindow(9, 0).filter(({ small }) => small).map(({ index }) => index)).toEqual([4]);
  const middle = samePlaceDotWindow(9, 4);
  expect(middle.map(({ index }) => index)).toEqual([2, 3, 4, 5, 6]);
  expect(middle.filter(({ small }) => small).map(({ index }) => index)).toEqual([2, 6]);
  expect(samePlaceDotWindow(9, 8).map(({ index }) => index)).toEqual([4, 5, 6, 7, 8]);
});
