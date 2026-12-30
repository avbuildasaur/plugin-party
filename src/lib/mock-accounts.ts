/** These ids are seed profiles to hide from feeds. They are not a sign-in path. */
const MOCK_ACCOUNT_IDS = new Set([
  "11111111-1111-4111-8111-111111111111",
  "22222222-2222-4222-8222-222222222222",
  "ff7bcb81-09c0-4994-afd3-946655b12472",
  "016434b5-27ae-4220-87d7-d63871803a00",
  "7f10085c-a4a1-457c-8184-506963740ded",
  "217b9394-8705-4fa9-9595-fb40c70f5940",
  "414b29e7-26ed-4bb3-8456-621fb527bd7b",
  "66a64374-83be-4bdf-b69d-ce1ebec1e1c6",
  "474af294-6834-4f5c-ae1c-ff56a4e8a6b6",
  "ce66deac-d3b5-4bf5-9986-855763444762",
]);

export function isMockAccount(id: string): boolean {
  return id === "ankit" || id === "alexis" || id.startsWith("dev-") || MOCK_ACCOUNT_IDS.has(id);
}
