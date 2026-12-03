import { shareOnWeb } from "./shareOnWeb";

const data = { title: "Football", url: "https://happengo.app/events/fixture" };

test("invokes the browser share sheet before awaiting anything", async () => {
  const share = jest.fn(async () => {});
  const copy = jest.fn(async () => {});
  const outcome = shareOnWeb({ share, canShare: () => true }, data, copy);
  expect(share).toHaveBeenCalledWith(data);
  await expect(outcome).resolves.toBe("shared");
  expect(copy).not.toHaveBeenCalled();
});

test("cancelling the share sheet does not copy, while unsupported sharing falls back", async () => {
  const share = jest.fn(async () => { throw Object.assign(new Error(), { name: "AbortError" }); });
  const copy = jest.fn(async () => {});
  await expect(shareOnWeb({ share }, data, copy)).resolves.toBe("cancelled");
  expect(copy).not.toHaveBeenCalled();
  await expect(shareOnWeb({}, data, copy)).resolves.toBe("copied");
  expect(copy).toHaveBeenCalledTimes(1);
});
