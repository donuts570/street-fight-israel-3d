// Checks Eretz Ir answers with Cloudflare Workers AI (free daily allowance).
const MODELS = ["@cf/openai/gpt-oss-120b", "@cf/meta/llama-3.3-70b-instruct-fp8-fast"];

const RULES = `You are a strict referee of the Israeli word game "Eretz Ir". Answers are in Hebrew.
For every numbered item decide if the answer really belongs to its category.
Reject: invented or nonsense words; Hebrew spelling mistakes, including swapping letters that sound alike (ת/ט, כ/ק/ח, א/ע/ה, ס/ש, ב/ו); words that belong to another category.
Accept normal spelling variants that Israelis commonly use.
Categories: עיר = a real city or town anywhere. חי = an animal. צומח = a plant, tree, flower, fruit or vegetable. דומם = a physical non-living object or material. שם של בן = a real male given name. שם של בת = a real female given name. מקצוע = a real job. מאכל = a real food or dish. אדם מפורסם = a real, well known person written with first AND family name (or a well known full stage name of at least two words); reject unknown combinations.
Reply with JSON only, no other text: {"bad":[{"i":<item number>,"why":"<very short reason in Hebrew>"}]}. If everything is fine reply {"bad":[]}.`;

function textOf(result: any): string {
  if (typeof result?.response === "string") return result.response;
  if (result?.response?.bad) return JSON.stringify(result.response);
  const choice = result?.choices?.[0]?.message?.content;
  if (typeof choice === "string") return choice;
  return (result?.output ?? []).filter((o: any) => o.type === "message")
    .flatMap((o: any) => o.content ?? []).map((c: any) => c.text ?? "").join("");
}

export async function judge(request: Request, env: any): Promise<Response> {
  const body: any = await request.json().catch(() => null);
  const items = Array.isArray(body?.items) ? body.items.slice(0, 150) : [];
  const list = items.map((it: any, i: number) => `${i}. ${String(it.c).slice(0, 20)}: ${String(it.w).replace(/\s+/g, " ").slice(0, 30)}`).join("\n");
  if (!items.length) return Response.json({ ok: true, bad: [] });
  for (const model of MODELS) {
    try {
      const options = model.includes("gpt-oss")
        ? { instructions: RULES, input: list, reasoning: { effort: "low" }, max_output_tokens: 3000 }
        : { messages: [{ role: "system", content: RULES }, { role: "user", content: list }], max_tokens: 1500, temperature: 0 };
      const text = textOf(await env.AI.run(model, options));
      const found = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
      if (!Array.isArray(found.bad)) continue;
      const bad = found.bad.filter((b: any) => Number.isInteger(b?.i) && b.i >= 0 && b.i < items.length)
        .map((b: any) => ({ i: b.i, why: String(b.why ?? "").slice(0, 60) }));
      return Response.json({ ok: true, bad });
    } catch (e) {
      console.log("judge failed", model, String(e));
    }
  }
  return Response.json({ ok: false, bad: [] });
}
