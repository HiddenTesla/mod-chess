// 查找必需元素，找不到直接抛错，避免到处写非空断言。
export function requireElement<T extends Element>(
  selector: string,
  scope: ParentNode = document,
): T {
  const el = scope.querySelector<T>(selector);
  if (!el) throw new Error(`找不到元素：${selector}`);
  return el;
}
