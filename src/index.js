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
      return `Clicked selector: ${selector}`;
    } catch (err) {
      return `ERROR: selector not found: ${selector}`;
    }
  },
});

// Fills an input/textarea using a selector
const fill_selector = tool({
  name: "fill_selector",
  description: "Fill an input (selector) with text (reliable).",
  parameters: z.object({ selector: z.string(), text: z.string() }).strict(),
  async execute({ selector, text }) {
    try {
      await page.waitForSelector(selector, { timeout: 7000 });
      // prefer fill which sets value and dispatches input events
      await page.fill(selector, text);
      return `Filled ${selector} with text (len=${text.length})`;
    } catch (err) {
      return `ERROR: could not fill ${selector}: ${String(err)}`;
    }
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
  ],
  instructions: `
  You are an browser automate agent where you open the browser first by given tools and do the specific job if you need or want to analyze  you can take a screenshot and analyze it completly what is happening and according to the screenshot you decide the next move and go on a loop until it is completed. For detailed i have given you more rules how you should perform. I have give you dummy data what you can fill instead
  First Name: Jhon
  Last Name: Doe
  Email: Jhon@Doe.com
  Password: Password12345
  Confirmed Password: Password12345
  
  it will ask for firstname, lastname, email, password, confirm password and then submit. so, you have to type same password 2 times. Every field have different input box you have to fill in respective input box.

  Goal: Open the site, on the left side sidebar find the Authentication and then Sign Up form (or go directly to /auth/signup if not visible) fill all required signup fields with dumy but plausible data, and submit the form.

  Rules:
  - When filling forms use 'fill_selector' (preffered) because it directly sets value reliavily.
  - Only fall back to 'click_selector' + 'type_text' if selectore is unkown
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

chatWIthAgent("https://ui.chaicode.com");
