import { expect, test } from "@playwright/test";

test("historical imagery and reference are independent on the shared map", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  let evaluationRequests = 0;
  page.on("request", req => {
    if (req.url().endsWith("/demo/soberanes/evaluation")) evaluationRequests++;
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Soberanes 2016", exact: true }).click();
  await expect(page.getByText("20 map detections", {exact: false})).toBeVisible();
  await expect(page.getByText("23,197.6 ha", {exact:true})).toBeVisible();
  expect(evaluationRequests).toBe(0);
  await Promise.all([
    page.waitForResponse(r => r.url().endsWith("/demo/soberanes/evaluation") && r.ok()),
    page.getByRole("button", {name:/Evaluation Ref/}).click(),
  ]);
  expect(evaluationRequests).toBe(1);
  expect(errors).toEqual([]);
});

test("operator can assess, control, and safely return the isolated simulation", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Synthetic reconnaissance scenario",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Assess reconnaissance",exact:true}).click();
  await expect(page.getByText(/^(GO|GO_REDUCED)$/)).toBeVisible();
  await page.getByRole("button",{name:"Create simulated mission"}).click();
  await page.getByRole("button",{name:"Start",exact:true}).click();
  await page.getByRole("button",{name:"Pause",exact:true}).click();
  await expect(page.getByText(/ENROUTE.*PAUSED|SWEEPING.*PAUSED/)).toBeVisible();
  await page.getByRole("button",{name:"Resume",exact:true}).click();
  await expect(page.getByText(/Simulated telemetry/)).toBeVisible();
  await page.getByRole("button",{name:"Inject synthetic gust"}).click();
  await expect(page.getByText(/Mission completed/)).toBeVisible({timeout:60000});
  await expect(page.getByLabel("Mission events")).toContainText("synthetic wind");
  await expect(page.getByRole("button",{name:"Start",exact:true})).toHaveCount(0);
});

test("mobile panels, unavailable API and empty results", async ({ page }) => {
  await page.setViewportSize({width:390,height:844});
  await page.route("**/api/v1/incidents?*", route => route.fulfill({json:{items:[],limit:200,offset:0,total:0}}));
  await page.goto("/");
  await page.getByRole("button",{name:"incident",exact:true}).click();
  await expect(page.getByText(/No saved candidate snapshot/)).toBeVisible();
  await page.route("**/api/v1/health", route => route.fulfill({status:503,json:{detail:"Database unavailable"}}));
  await page.getByRole("button",{name:"Refresh",exact:true}).click();
  await expect(page.getByText("API unavailable",{exact:true})).toBeVisible();
});
