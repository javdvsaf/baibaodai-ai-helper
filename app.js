const storageKey = "baibaodai-state-v1";
const deepSeekProxyUrl = "/api/ask";
const feedbackProxyUrl = "/api/feedback";

const fields = ["country", "age", "gender", "family", "education", "work", "pressure"];

const state = loadState();
let lastAnswer = "";
let toastTimer = 0;

const authScreen = document.querySelector("#authScreen");
const profileScreen = document.querySelector("#profileScreen");
const appScreen = document.querySelector("#appScreen");
const loginForm = document.querySelector("#loginForm");
const profileForm = document.querySelector("#profileForm");
const questionForm = document.querySelector("#questionForm");
const ratingForm = document.querySelector("#ratingForm");
const profileCount = document.querySelector("#profileCount");
const welcomeText = document.querySelector("#welcomeText");
const answerCard = document.querySelector("#answerCard");
const answerBody = document.querySelector("#answerBody");
const engineBadge = document.querySelector("#engineBadge");
const ratingCard = document.querySelector("#ratingForm");
const askButton = document.querySelector("#askButton");
const toast = document.querySelector("#toast");

init();

function init() {
  document.documentElement.classList.add("js-ready");
  normalizeState();
  loginForm.addEventListener("submit", onLogin);
  profileForm.addEventListener("input", updateProfileCount);
  profileForm.addEventListener("change", updateProfileCount);
  profileForm.addEventListener("submit", onSaveProfile);
  questionForm.addEventListener("submit", onAsk);
  ratingForm.addEventListener("submit", onRate);

  document.querySelector("#editProfile").addEventListener("click", () => {
    fillProfileForm();
    showScreen(profileScreen);
  });
  document.querySelector("#backToLogin").addEventListener("click", () => showScreen(authScreen));
  document.querySelector("#demoProfile").addEventListener("click", fillDemoProfile);
  document.querySelector("#copyAnswer").addEventListener("click", copyAnswer);
  setupCustomSelects();

  if (state.currentUser) {
    currentProfile() && countFilled(currentProfile()) >= 3 ? enterApp() : showProfile();
  } else {
    showScreen(authScreen);
  }
}

function onLogin(event) {
  event.preventDefault();
  const name = new FormData(loginForm).get("loginName").trim() || "体验用户";

  state.currentUser = name;
  state.users[name] = state.users[name] || {
    name,
    profile: {},
    history: [],
    ratings: [],
    createdAt: new Date().toISOString(),
  };
  state.users[name].lastLoginAt = new Date().toISOString();
  saveState();
  showProfile();
}

function showProfile() {
  fillProfileForm();
  showScreen(profileScreen);
}

function onSaveProfile(event) {
  event.preventDefault();
  const profile = Object.fromEntries(new FormData(profileForm).entries());
  const apiKey = String(profile.apiKey || "").trim();
  delete profile.apiKey;
  const filled = countFilled(profile);

  if (filled < 3) {
    showToast("至少填写 3 项档案，才能进入问题界面。");
    updateProfileCount();
    return;
  }

  const user = currentUserRecord();
  user.profile = profile;
  user.apiKey = apiKey;
  saveState();
  enterApp();
}

async function onAsk(event) {
  event.preventDefault();
  const question = document.querySelector("#questionInput").value.trim();
  if (!question) return;

  askButton.disabled = true;
  askButton.textContent = "分析中...";
  answerCard.classList.add("hidden");
  ratingCard.classList.add("hidden");

  try {
    const result = await askAi(question, currentProfile());
    lastAnswer = result.answer;
    engineBadge.textContent = result.engine;
    answerBody.innerHTML = formatAnswer(result.answer);
    answerCard.classList.remove("hidden");
    ratingCard.classList.remove("hidden");
    const user = currentUserRecord();
    user.history = user.history || [];
    user.history.unshift({
      question,
      answer: result.answer,
      engine: result.engine,
      createdAt: new Date().toISOString(),
    });
    user.history = user.history.slice(0, 30);
    saveState();
  } catch (error) {
    lastAnswer = "";
    engineBadge.textContent = "接口未连接";
    answerBody.innerHTML = formatAnswer(buildConnectionHelp(error));
    answerCard.classList.remove("hidden");
    showToast("AI 接口未连接，请看下方提示。");
  } finally {
    askButton.disabled = false;
    askButton.textContent = "开始分析";
  }
}

function buildConnectionHelp(error) {
  const reason = error?.message || "AI 分析失败。";
  const isFilePage = window.location.protocol === "file:";

  return `【没有输出的原因】
${reason}

${isFilePage ? "你现在是直接打开本地文件，页面没有后端接口，所以不能调用 AI。" : "当前网页没有连上 /api/ask，通常是服务没启动、端口不对，或者档案里还没填自己的 DeepSeek API Key。"}

【怎么处理】
第一步：打开系统终端。

第二步：进入项目目录：
cd "/Users/a111/Documents/百宝袋（利益分析）"

第三步：启动服务：
node server.js

第四步：用这个地址打开网页：
http://127.0.0.1:4173/

【注意】
每个用户需要在档案页填写自己的 DeepSeek API Key，提问时才会调用 AI。正式上线请使用 HTTPS。`;
}

function onRate(event) {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(ratingForm).entries());
  if (!data.score && !data.reason.trim()) {
    showToast("评分和原因都是选填；想提交的话至少填一项。");
    return;
  }

  const rating = {
    score: data.score || "",
    reason: data.reason.trim(),
    answer: lastAnswer,
    user: state.currentUser || "",
    createdAt: new Date().toISOString(),
  };
  const user = currentUserRecord();
  user.ratings = user.ratings || [];
  user.ratings.unshift(rating);
  saveState();
  sendFeedback(rating);
  ratingForm.reset();
  showToast("评分已保存到本机。接服务器后可自动发给管理员。");
}

async function askAi(question, profile) {
  if (deepSeekProxyUrl) {
    const response = await fetch(deepSeekProxyUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "deepseek-v4-flash",
        profile,
        question,
        apiKey: currentUserRecord()?.apiKey || "",
        system: buildSystemPrompt(profile),
      }),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || "AI 接口暂时不可用。");
    }
    const data = await response.json();
    return {
      engine: data.engine || "AI 深度分析",
      answer: data.answer || data.choices?.[0]?.message?.content || "",
    };
  }

  return {
    engine: "离线演示",
    answer: buildLocalAnswer(question, profile),
  };
}

function buildSystemPrompt(profile) {
  return `你是一个给普通人排忧解难的顾问。你要结合用户档案和当下问题认真推理，但回答必须是普通人听得懂的大白话。

内部判断顺序：
1. 先看身体安全、基本收入、债务、住处、工作、法律风险、眼前能不能撑住。
2. 再看亲密关系、家庭关系、名声信誉、长期选择和未来机会。
3. 如果眼前现实风险很高，先给保底方案；如果现实风险可控，再处理关系、情绪和长期选择。

输出要求：
- 不要暴露内部判断框架，不要用专业术语给用户上课。
- 不要讲玄学，不要端着说教。
- 必须结合用户档案：${summarizeProfile(profile)}
- 用四段回答：【是什么】【为什么】【怎么做】【一句话】
- “怎么做”要给今天能做的具体步骤。
- 如涉及自伤、暴力、严重疾病、违法风险，要先建议立即找身边可信的人、当地紧急服务或专业机构。`;
}

function buildLocalAnswer(question, profile) {
  const profileLine = summarizeProfile(profile);
  const topic = detectTopic(question);
  const level = detectLevel(profile);
  const actionStyle = level === "plain" ? "先别想一步到位，先把今天能做的事做小。" : "先把问题拆成可判断、可执行、可复盘的几步。";

  return `根据你的档案：${profileLine}

【是什么】
你现在问的核心不是“我是不是不行”，而是这件事会不会影响身体、钱、工作、住处和基本安全；然后再看它会不会影响感情、家庭和长期选择。

这次问题更偏向：${topic}。真正要解决的是：把风险降下来，把主动权拿回来。

【为什么】
人一焦虑，脑子容易把所有事混成一团。混在一起以后，就会觉得哪一步都难。其实大部分烦恼先分两层：
1. 眼前现实：会不会没钱周转、身体扛不住、工作出问题、住处不稳。
2. 长远影响：会不会伤到关系、家庭、名声、信誉和未来选择。

如果第一层已经危险，就先处理第一层，不要急着讲面子、情绪和大道理。如果第一层还稳，就再处理第二层，别因为一时情绪把长期关系打碎。

【怎么做】
第一步：写清楚最坏结果。只写事实，不写吓自己的话。比如“最多损失多少钱”“最晚哪天必须决定”“谁会受到影响”。

第二步：保底。今天就准备一个保底方案：钱不够找谁周转，工作不稳投哪 3 个机会，身体不舒服先约检查，关系紧张先停止吵架。

第三步：找关键人说清楚。用一句话说：“我现在卡在什么地方，我需要什么帮助，我能给出什么承诺。”别绕，别赌气。

第四步：给自己 24 小时缓冲。重大决定不要在熬夜、愤怒、恐惧的时候做。先睡觉、吃饭、洗澡，把身体拉回来，脑子才会正常。

第五步：设一个小结果。${actionStyle} 今天只完成一个动作：打一个电话、列一张账单、发一份简历、约一次沟通，或者把问题继续写细。

【一句话】
先保命、保钱、保身体和基本安全；再保关系、面子和长期选择。顺序别反，烦恼就会少一半。`;
}

function detectTopic(question) {
  const text = question.toLowerCase();
  if (text.includes("钱") || text.includes("债") || text.includes("工资") || text.includes("收入")) return "钱和现实压力";
  if (text.includes("工作") || text.includes("辞职") || text.includes("老板") || text.includes("同事")) return "工作和前途选择";
  if (text.includes("婚") || text.includes("恋") || text.includes("对象") || text.includes("分手")) return "亲密关系";
  if (text.includes("父母") || text.includes("孩子") || text.includes("家庭")) return "家庭关系";
  if (text.includes("病") || text.includes("焦虑") || text.includes("抑郁") || text.includes("睡不着")) return "身心状态";
  return "现实选择和情绪压力";
}

function detectLevel(profile) {
  const education = profile.education || "";
  return education.includes("初中") || education.includes("高中") || !education ? "plain" : "structured";
}

function summarizeProfile(profile) {
  const labels = {
    country: "地区",
    age: "年龄",
    gender: "性别",
    family: "家庭",
    education: "教育",
    work: "工作",
    pressure: "压力",
  };
  return fields
    .filter((key) => profile[key]?.trim())
    .map((key) => `${labels[key]}：${profile[key].trim()}`)
    .join("；") || "暂未填写";
}

function fillProfileForm() {
  loginForm.loginName.value = state.currentUser || "";
  const user = currentUserRecord();
  const profile = currentProfile();
  fields.forEach((key) => {
    if (profileForm.elements[key]) profileForm.elements[key].value = profile?.[key] || "";
  });
  if (profileForm.elements.apiKey) profileForm.elements.apiKey.value = user?.apiKey || "";
  syncCustomSelects();
  updateProfileCount();
}

function fillDemoProfile() {
  const demo = {
    country: "中国",
    age: "28",
    gender: "男",
    family: "单身独居",
    education: "本科",
    work: "上班族",
    pressure: "工作和收入压力比较大，最近有点焦虑。",
  };
  fields.forEach((key) => {
    if (profileForm.elements[key]) profileForm.elements[key].value = demo[key] || "";
  });
  syncCustomSelects();
  updateProfileCount();
}

function setupCustomSelects() {
  document.querySelectorAll(".custom-select").forEach((select) => {
    const trigger = select.querySelector(".select-trigger");
    const input = select.querySelector("input");

    trigger.addEventListener("click", () => {
      const willOpen = !select.classList.contains("open");
      closeCustomSelects();
      select.classList.toggle("open", willOpen);
      trigger.setAttribute("aria-expanded", String(willOpen));
    });

    select.querySelectorAll(".select-menu button").forEach((option) => {
      option.addEventListener("click", () => {
        input.value = option.dataset.value;
        input.dispatchEvent(new Event("change", { bubbles: true }));
        syncCustomSelect(select);
        closeCustomSelects();
      });
    });
  });

  document.addEventListener("click", (event) => {
    if (!event.target.closest(".custom-select")) closeCustomSelects();
  });
}

function closeCustomSelects() {
  document.querySelectorAll(".custom-select.open").forEach((select) => {
    select.classList.remove("open");
    select.querySelector(".select-trigger").setAttribute("aria-expanded", "false");
  });
}

function syncCustomSelects() {
  document.querySelectorAll(".custom-select").forEach(syncCustomSelect);
}

function syncCustomSelect(select) {
  const input = select.querySelector("input");
  const trigger = select.querySelector(".select-trigger");
  const value = input.value;
  trigger.textContent = value || "请选择";
  select.querySelectorAll(".select-menu button").forEach((option) => {
    option.classList.toggle("selected", option.dataset.value === value);
  });
}

function updateProfileCount() {
  const profile = Object.fromEntries(new FormData(profileForm).entries());
  const filled = countFilled(profile);
  profileCount.textContent = `已填写 ${filled} 项${filled < 3 ? "，还差 " + (3 - filled) + " 项" : "，可以进入"}`;
}

function countFilled(profile) {
  return fields.filter((key) => String(profile[key] || "").trim()).length;
}

function enterApp() {
  welcomeText.textContent = `${state.currentUser}，你好`;
  showScreen(appScreen);
}

function showScreen(screen) {
  [authScreen, profileScreen, appScreen].forEach((item) => item.classList.add("hidden"));
  screen.classList.remove("hidden");
}

function formatAnswer(text) {
  return escapeHtml(text).replace(/【([^】]+)】/g, "<strong>【$1】</strong>");
}

async function copyAnswer() {
  if (!lastAnswer) return;
  try {
    await navigator.clipboard.writeText(lastAnswer);
    showToast("答案已复制。");
  } catch {
    showToast("复制失败，请长按答案手动复制。");
  }
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("show"), 2200);
}

function loadState() {
  try {
    return JSON.parse(localStorage.getItem(storageKey)) || {};
  } catch {
    return {};
  }
}

function normalizeState() {
  state.users = state.users || {};
  if (state.user?.name && !state.currentUser) {
    state.currentUser = state.user.name;
    state.users[state.user.name] = {
      name: state.user.name,
      profile: state.profile || {},
      history: state.history || [],
      ratings: state.ratings || [],
      createdAt: state.user.loginAt || new Date().toISOString(),
    };
  }
}

function currentUserRecord() {
  if (!state.currentUser) return null;
  state.users[state.currentUser] = state.users[state.currentUser] || {
    name: state.currentUser,
    profile: {},
    history: [],
    ratings: [],
    createdAt: new Date().toISOString(),
  };
  return state.users[state.currentUser];
}

function currentProfile() {
  return currentUserRecord()?.profile || {};
}

function saveState() {
  localStorage.setItem(storageKey, JSON.stringify(state));
}

function sendFeedback(rating) {
  if (!feedbackProxyUrl) return;
  fetch(feedbackProxyUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(rating),
  }).catch(() => {});
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (char) => {
    const map = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" };
    return map[char];
  });
}
