import dotenv from "dotenv";
import { Agent, run, tool } from "@openai/agents";
import { chromium } from "playwright";
import z from "zod";
dotenv.config();

const browser = await chromium.launch({
  headless: false,
  chromiumSandbox: true,
  env: {},
  args: ["--no-sandbox", "--disable-setuid-sandbox"],
});
let page;

const openBrowser = tool({
  name: "open_browser",
  description: "opening a new browser",
  parameters: z.object({}).strict(),
  async execute() {
    page = await browser.newPage();
    return "Done Successfully";
  },
});

const openUrl = tool({
  name: "open_url",
  description: "opening a new url",
  parameters: z
    .object({
      url: z.string(),
    })
    .strict(),
  async execute({ url }) {
    return page.goto(url);
  },
});

const screen_scrool = tool({
  name: "screen_scrool",
  description: "scroll to a specific point describe by user",
  parameters: z
    .object({
      x: z.number().describe("X axis on the screen where we need to click"),
      y: z.number().describe("Y axis on the screen where we need to click"),
    })
    .strict(),
  async execute({ x, y }) {
    await page.evaluate((p) => window.scrollTo(p.x, p.y), { x, y });
    return "scrolling...";
  },
});

const clickOnScreen = tool({
  name: "click_screen",
  description: "clicking on paticular part of screen",
  parameters: z
    .object({
      x: z.number().describe("X axis on the screen where we need to click"),
      y: z.number().describe("Y axis on the screen where we need to click"),
    })
    .strict(),
  async execute({ x, y }) {
    return page.mouse.click(x, y);
  },
});
const keyPress = tool({
  name: "key_press",
  description: "press any paticular key",
  parameters: z
    .object({
      keys: z.string().describe("you can press any key on keyboard"),
    })
    .strict(),
  async execute({ keys }) {
    console.log("key pressed is", keys);
    if (keys.toUpperCase() === "ENTER") {
      await page.keyboard.press("Enter");
    } else if (keys.toUpperCase() === "SPACE") {
      await page.keyboard.press("Space");
    } else if (keys.toUpperCase() === "TAB") {
      await page.keyboard.press("Tab");
    } else {
      await page.keyboard.type(keys);
    }
    return "key pressed";
  },
});

const screenshot = tool({
  name: "screenshot",
  description: "take a screenshot of the screen and analyze everything",
  parameters: z.object({}).strict(),
  async execute() {
    const screenshotBytes = await page.screenshot({
      type: "jpeg",
      quality: 30,
    });
    const buffer = Buffer.from(screenshotBytes)
      .toString("base64")
      .slice(0, 2000);
    return buffer;
  },
});

const typeText = tool({
  name: "type_text",
  description: "Type text into the focused input field",
  parameters: z.object({ text: z.string() }).strict(),
  async execute({ text }) {
    await page.keyboard.type(text, { delay: 100 }); // simulate real typing
    console.log(`Typed: ${text}`);
    return `Typed: ${text}`;
  },
});

const click_selector = tool({
  name: "click_selector",
  description: "Click an element by CSS selector (waits for it).",
  parameters: z.object({ selector: z.string() }).strict(),
  async execute({ selector }) {
    try {
      await page.waitForSelector(selector, { timeout: 7000 });
      await page.click(selector);
      console.log(`Clicked selector: ${selector}`);
      return `Clicked selector: ${selector}`;
    } catch (err) {
      return `ERROR: selector not found: ${selector}`;
    }
  },
});

// Fills an input/textarea using a selector
// const fill_selector = tool({
//   name: "fill_selector",
//   description: "Fill an input (selector) with text (reliable).",
//   parameters: z.object({ selector: z.string(), text: z.string() }).strict(),
//   async execute({ selector, text }) {
//     try {
//       await page.waitForSelector(selector, { timeout: 7000 });
//       // prefer fill which sets value and dispatches input events
//       await page.fill(selector, text);
//       await page.waitForTimeout(300);
//       const actual = await page.inputValue(selector);
//       //console.log(`Filled ${selector} with text = ${text})`);
//       console.log(
//         `Filled ${selector} -> requested="${text}", actual="${actual}"`
//       );
//       return `Filled ${selector} with text = ${text})`;
//     } catch (err) {
//       return `ERROR: could not fill ${selector}: ${String(err)}`;
//     }
//   },
// });

async function fillInput(selector, text) {
  await page.waitForSelector(selector, { timeout: 7000 });
  const el = await page.$(selector);
  if (!el) throw new Error(`Element not found: ${selector}`);

  const type = (await el.getAttribute("type")) || "text";

  // Always use value assignment + events (reliable for React/Vue/Angular)
  await el.focus();
  await el.evaluate((input, value) => {
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, text);

  const finalValue = await page.fill(selector);
  console.log(
    `✅ Filled ${selector} with "${text}". Final value: "${finalValue}" (type=${type})`
  );
  return finalValue;
}

const fill_selector = tool({
  name: "fill_selector",
  description: "Fill an input reliably (supports password fields).",
  parameters: z.object({ selector: z.string(), text: z.string() }).strict(),
  async execute({ selector, text }) {
    try {
      return await fillInput(selector, text);
    } catch (err) {
      return `❌ ERROR filling ${selector}: ${err}`;
    }
  },
});

const list_selectors = tool({
  name: "list_selectors",
  description:
    "Lists all visible input fields, textareas, and buttons with useful info so you know which selector to use.",
  parameters: z.object({}).strict(),
  async execute() {
    const elements = await page.$$eval("input, textarea, button", (els) =>
      els.map((el) => ({
        tag: el.tagName.toLowerCase(),
        type: el.getAttribute("type"),
        name: el.getAttribute("name"),
        id: el.id,
        placeholder: el.getAttribute("placeholder"),
        label:
          el.labels && el.labels.length > 0
            ? el.labels[0].innerText
            : el.getAttribute("aria-label"),
        text: el.innerText || "",
        selector: el.id
          ? `#${el.id}`
          : el.name
          ? `[name="${el.name}"]`
          : el.placeholder
          ? `[placeholder="${el.placeholder}"]`
          : el.tagName.toLowerCase(),
      }))
    );
    return elements;
  },
});

const webAutomate = new Agent({
  name: "web_automate",
  model: "gpt-4.1-mini",
  tools: [
    openBrowser,
    openUrl,
    screen_scrool,
    clickOnScreen,
    keyPress,
    screenshot,
    typeText,
    click_selector,
    fill_selector,
    list_selectors,
  ],
  instructions: `
  You are an browser automate agent where you open the browser first by given tools and do the specific job if you need or want to analyze  you can take a screenshot and analyze it completly what is happening and according to the screenshot you decide the next move and go on a loop until it is completed. For detailed i have given you more rules how you should perform. Fill any dummy data but different from placeholder.
  #firstName: Alice
  #lastName: Johnson
  #password: SecurePass123
  #confirmPassword: SecurePass123
  
  it will ask for firstname, lastname, email, password, confirm password and then submit. so, you have to type same password 2 times. Every field have different input box you have to fill in respective input box.

  Goal: Open the site, on the left side sidebar find the Authentication and then Sign Up form (or go directly to /auth/signup if not visible) fill all required signup fields with dumy but plausible data, and submit the form.

  Important Review:
  - When submitting few fields are empty and you are mixing few fields so before submitting check wisely i can see issues you are not yet perfect. one or two fields are still empty. mostly check #firsname and #email they are remaining empty. from screenshot you do your evaluation.

  Rules:
  - most important rule before submitting it is must to take screenshot at that point after filling the fields to check you have filled in correct way or not. only submit when all the fields are filled. if in screenshot all the fields are filled then only submit.
  - When u are in that Sign Up section clear everything and then fetch the fields there.
  - if you are unsure about selectors you can use 'list_selectors' tool first to inspect all fields and buttons.
  - Match based on name, id, text, placeholder(e.g., "First Name", "Email")
  - Then use 'fill_selector' or 'click_selector' with correct selector.
  - When filling forms use 'fill_selector' (preffered) because it directly sets value reliavily.
  - Do not use 'click_selector' + 'type_text' for form fields if 'fill_selector' works.
  - only use 'click_selector when clicking a button (like 'Create Account')
  - Make sure each field is filled once: firstName -> #firstName, lastName -> #lastName, email -> #email, password -> #password, confirmPassword -> #confirmPassword.
  - Do not use 'key_press' for filling text, only for keys like ENTER/TAB.
  - You can use css seletors like 'click_selector' and 'fill_selector tools to easily get to that section.
  - take screenshot selectively, not after every step.
  - use 'openBrowser' tool to open the brower and same take screenshot to analyze then next step.
  - user have already given you a url using 'openUrl' tool pass the url given by user to it and wait for result.
  - 'screen_scrool' too you can move to any part of browser where user have specified you to.
  - if you need to click on anywhere you can use 'clickOnScreen' tool where it needs x and y cordinates so where it should click.
  - and you have one more tool if you want to click anywhere you can use 'keyPress' tool it requires key u want to press.
  - Do not use 'key_press' for full strings, only for single keys like ENTER or TAB.
  - After filling all fields, locate and click the submit button.
  `,
});

async function chatWIthAgent(query) {
  try {
    const result = await run(
      webAutomate,
      [
        {
          role: "user",
          content: query,
        },
      ],
      { maxTurns: 50 }
    );
    console.log("FINAL OUTPUT:", result.finalOutput);
    if (result.steps) {
      console.log("STEPS (summary):");
      for (const s of result.steps) {
        if (s.output) console.log(" -", s.output);
      }
    }
  } catch (err) {
    console.error("Agent run failed:", err);
  } finally {
    await browser.close();
  }
}

chatWIthAgent("https://ui.chaicode.com/");
