import { seedDisplayName } from "./seedDisplayName";

function token(claims: Record<string, string>) {
  return `header.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.signature`;
}

test("skips an email-as-name and does not fall back to email or nickname", async () => {
  const profile = { read: jest.fn(), save: jest.fn() };
  await seedDisplayName(token({ name: "ana@example.com", email: "ana@example.com", nickname: "ana" }), profile);
  expect(profile.read).not.toHaveBeenCalled();
  expect(profile.save).not.toHaveBeenCalled();
});

test("combines given and family names when the name is an email", async () => {
  const profile = { read: jest.fn().mockResolvedValue(null), save: jest.fn() };
  await seedDisplayName(token({ name: "ana@example.com", given_name: " Ana ", family_name: "Sá" }), profile);
  expect(profile.save).toHaveBeenCalledWith("Ana Sá");
});

test("keeps an existing display name", async () => {
  const profile = { read: jest.fn().mockResolvedValue("Saved"), save: jest.fn() };
  await seedDisplayName(token({ name: "Another Name" }), profile);
  expect(profile.read).toHaveBeenCalledTimes(1);
  expect(profile.save).not.toHaveBeenCalled();
});

test("ignores malformed tokens", async () => {
  const profile = { read: jest.fn(), save: jest.fn() };
  await seedDisplayName("a.not_json.c", profile);
  await seedDisplayName(token({ name: "Ana" }).split(".").slice(0, 2).join("."), profile);
  expect(profile.read).not.toHaveBeenCalled();
});
