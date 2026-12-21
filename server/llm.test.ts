import assert from "node:assert/strict";
import { test } from "node:test";
import { LlmHardError, isLlmHardError } from "./llm.ts";

test("hard error is recognizable", () => {
  const error = new LlmHardError("密钥不对或没有权限，请改配置后再试。");
  assert.equal(isLlmHardError(error), true);
  assert.equal(isLlmHardError(new Error("模型请求失败 500")), false);
});
