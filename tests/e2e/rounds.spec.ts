import { expect, test, type Page } from "@playwright/test";
const email=process.env.ROUNDS_TEST_EMAIL;
const password=process.env.ROUNDS_TEST_PASSWORD;
async function login(page:Page){
 await page.goto("/login",{waitUntil:"domcontentloaded"});
 await expect(page.getByLabel("Officer email")).toBeEnabled();
 await page.getByLabel("Officer email").fill(email!);
 await page.getByLabel("Password").fill(password!);
 await page.getByRole("button",{name:"Sign in"}).click();
 await expect(page.getByRole("link",{name:"LegalMetrics"})).toBeVisible();
}
test("sign-in layout at narrow widths",async({page})=>{
 for(const width of [320,390,768,1024,1280,1440]){
  await page.setViewportSize({width,height:850});await page.goto("/login",{waitUntil:"domcontentloaded"});
  await expect(page.getByLabel("Officer email")).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 }
});
test("officer can open the standalone scanner and prepare several photos",async({page})=>{
 test.skip(!email||!password,"Requires an isolated officer account");
 await login(page);await page.goto("/scan");
 const fixtures=["Front","Back"].map(name=>({name:name+".png",mimeType:"image/png",
  buffer:Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jkMsAAAAASUVORK5CYII=","base64")}));
 await page.locator('input[type=file]').setInputFiles(fixtures);
 await expect(page.getByRole("button",{name:"Analyze package"})).toBeEnabled();
 await expect(page.getByRole("button",{name:"Back",exact:true})).toBeVisible();
 await page.keyboard.press("ArrowRight");
 await expect(page.getByRole("button",{name:"Back",exact:true})).toHaveAttribute("aria-pressed","true");
 await page.goto("/visits");
 await expect(page.getByRole("heading",{name:"Visits",exact:true})).toBeVisible();
});
