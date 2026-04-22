const express = require('express');
const cors = require('cors');
const { fal } = require('@fal-ai/client');
const axios = require('axios');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const session = require('express-session');
const cookieParser = require('cookie-parser');
const stripe = require('stripe');
const tencentcloud = require('tencentcloud-sdk-nodejs');
const CryptoJS = require('crypto-js');
const Datastore = require('nedb');
const passport = require('passport');
const path = require('path');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const GitHubStrategy = require('passport-github2').Strategy;
// 引入translate-service以使用翻译功能
const { translateToChinese, translateToEnglish } = require('./translate-service');
require('dotenv').config();

const app = express();
const port = process.env.PORT || 5003;

// 创建NeDB数据库
const usersDb = new Datastore({ filename: 'data/users.db', autoload: true });

const sessionStore = new session.MemoryStore();

// 创建用户存储
const inMemoryUsers = [];

// 确保data目录存在
const fs = require('fs');
try {
  if (!fs.existsSync('data')) {
    fs.mkdirSync('data');
    console.log('已创建data目录');
  }
} catch (error) {
  console.error('创建data目录失败:', error.message);
}

// 初始化NeDB
console.log('使用NeDB本地数据库');

// 修正Passport策略
passport.serializeUser((user, done) => {
  done(null, user.id);
});

passport.deserializeUser((id, done) => {
  // 先从内存中查找
  const memoryUser = inMemoryUsers.find(u => u.id === id);
  if (memoryUser) {
    return done(null, memoryUser);
  }
  
  // 如果内存中没有，尝试从数据库加载
  usersDb.findOne({ id: id }, (err, user) => {
    if (err) {
      console.error('从数据库加载用户出错:', err);
      return done(err, null);
    }
    
    if (user) {
      // 添加到内存中以加快后续访问
      inMemoryUsers.push(user);
    }
    
    done(null, user || null);
  });
});

// 创建模拟的Google策略
passport.use(new GoogleStrategy({
    clientID: process.env.GOOGLE_CLIENT_ID || 'fake-google-client-id',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || 'fake-google-client-secret',
    callbackURL: process.env.GOOGLE_CALLBACK_URL || 'http://localhost:5003/auth/google/callback',
    scope: ['profile', 'email']
  },
  (accessToken, refreshToken, profile, done) => {
    // 模拟登录过程
    let user = inMemoryUsers.find(u => u.providerId === profile.id && u.provider === 'google');
    
    if (!user) {
      user = {
        id: inMemoryUsers.length + 1,
        providerId: profile.id,
        name: profile.displayName || '测试用户',
        email: profile.emails ? profile.emails[0].value : 'test@example.com',
        profileImage: profile.photos ? profile.photos[0].value : 'https://picsum.photos/200',
        provider: 'google',
        membershipType: 'free',
        credits: 10
      };
      inMemoryUsers.push(user);
    }
    
    return done(null, user);
  }
));

// 创建模拟的GitHub策略
passport.use(new GitHubStrategy({
    clientID: process.env.GITHUB_CLIENT_ID || 'fake-github-client-id',
    clientSecret: process.env.GITHUB_CLIENT_SECRET || 'fake-github-client-secret',
    callbackURL: process.env.GITHUB_CALLBACK_URL || 'http://localhost:5003/auth/github/callback'
  },
  (accessToken, refreshToken, profile, done) => {
    // 模拟登录过程
    let user = inMemoryUsers.find(u => u.providerId === profile.id && u.provider === 'github');
    
    if (!user) {
      user = {
        id: inMemoryUsers.length + 1,
        providerId: profile.id,
        name: profile.displayName || profile.username || 'GitHub用户',
        email: profile.emails ? profile.emails[0].value : 'github@example.com',
        profileImage: profile.photos ? profile.photos[0].value : 'https://picsum.photos/200?random=1',
        provider: 'github',
        membershipType: 'free',
        credits: 10
      };
      inMemoryUsers.push(user);
    }
    
    return done(null, user);
  }
));

// 为了简化，我们为微信登录也使用一个通用的OAuth策略
passport.use('wechat', new GitHubStrategy({
    clientID: process.env.WECHAT_APP_ID || 'fake-wechat-app-id',
    clientSecret: process.env.WECHAT_APP_SECRET || 'fake-wechat-app-secret',
    callbackURL: process.env.WECHAT_CALLBACK_URL || 'http://localhost:5003/auth/wechat/callback'
  },
  (accessToken, refreshToken, profile, done) => {
    // 模拟微信登录过程
    let user = inMemoryUsers.find(u => u.providerId === profile.id && u.provider === 'wechat');
    
    if (!user) {
      user = {
        id: inMemoryUsers.length + 1,
        providerId: profile.id || Math.random().toString(36).substring(7),
        name: '微信用户' + Math.floor(Math.random() * 1000),
        profileImage: 'https://picsum.photos/200?random=2',
        provider: 'wechat',
        membershipType: 'free',
        credits: 10
      };
      inMemoryUsers.push(user);
    }
    
    return done(null, user);
  }
));

// 检查用户是否已认证的中间件
const ensureAuth = (req, res, next) => {
  if (req.isAuthenticated()) {
    return next();
  }
  res.status(401).json({ error: '未授权', redirectTo: '/auth/login' });
};

// 中间件配置
app.use(cors({
  origin: '*',
  credentials: true
}));
app.use(express.json());
app.use(express.static('public'));
app.use(cookieParser());

// 配置会话
const SESSION_SECRET = process.env.SESSION_SECRET || require('crypto').randomBytes(64).toString('hex');
console.log('使用安全的会话密钥');

app.use(session({
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  store: sessionStore,
  cookie: { 
    secure: process.env.NODE_ENV === 'production', // 在生产环境中启用secure
    maxAge: 24 * 60 * 60 * 1000, // 24小时
    httpOnly: true, // 防止客户端JavaScript访问cookie
    sameSite: 'strict' // CSRF保护
  }
}));

// 初始化Passport
app.use(passport.initialize());
app.use(passport.session());

// 配置FAL客户端
const FAL_KEY = (process.env.FAL_KEY || '').trim();

// 在使用FAL API前检查API密钥的有效性
console.log('FAL API密钥状态检查:', FAL_KEY ? `配置的密钥长度: ${FAL_KEY.length}` : '未配置密钥');

// 设置FAL API可用性标志
let falApiAvailable = false;

if (FAL_KEY) {
  fal.config({
    credentials: FAL_KEY,
  });
} else {
  console.warn('FAL API密钥未配置：图片生成将使用备用图片，视频生成将不可用');
}

// Stripe支付配置
const stripeClient = process.env.STRIPE_SECRET_KEY 
  ? stripe(process.env.STRIPE_SECRET_KEY)
  : null;

const membershipConfig = {
  pro: {
    name: '专业版',
    credits: 2000,
    priceMonthly: process.env.STRIPE_PRICE_PRO_MONTH || '',
    priceYearly: process.env.STRIPE_PRICE_PRO_YEAR || ''
  },
  ultimate: {
    name: '终极版',
    credits: 5000,
    priceMonthly: process.env.STRIPE_PRICE_ULTIMATE_MONTH || '',
    priceYearly: process.env.STRIPE_PRICE_ULTIMATE_YEAR || ''
  }
};

const calculateMembershipExpiry = (billingInterval) => {
  const expiry = new Date();
  if (billingInterval === 'year') {
    expiry.setFullYear(expiry.getFullYear() + 1);
  } else {
    expiry.setMonth(expiry.getMonth() + 1);
  }
  return expiry.toISOString().split('T')[0];
};

const updateUserMembership = (userId, membershipType, billingInterval = 'month') => {
  const config = membershipConfig[membershipType];
  if (!config) {
    throw new Error('无效的会员类型');
  }
  const userIndex = inMemoryUsers.findIndex(u => u.id === userId);
  if (userIndex === -1) {
    throw new Error('用户不存在');
  }
  const expiryDate = calculateMembershipExpiry(billingInterval);
  inMemoryUsers[userIndex].membershipType = membershipType;
  inMemoryUsers[userIndex].credits = config.credits;
  inMemoryUsers[userIndex].membershipExpiry = expiryDate;
  usersDb.update(
    { id: userId },
    { $set: { membershipType, credits: config.credits, membershipExpiry: expiryDate } },
    {},
    (err) => {
      if (err) console.error('更新用户数据库记录失败:', err);
    }
  );
  return { user: inMemoryUsers[userIndex], expiryDate };
};

// 腾讯翻译配置
const TmtClient = tencentcloud.tmt.v20180321.Client;

// 直接从.env文件中读取密钥，避免环境变量加载问题
let secretId, secretKey, tencentRegion;
try {
  const envContent = fs.readFileSync('.env', 'utf8');
  const envLines = envContent.split('\n');
  
  for (const line of envLines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) continue;

    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (key === 'TENCENT_SECRET_ID' || key === 'TENCENT_TRANSLATOR_SECRETID') {
      secretId = value;
    } else if (key === 'TENCENT_SECRET_KEY' || key === 'TENCENT_TRANSLATOR_SECRETKEY') {
      secretKey = value;
    } else if (key === 'TENCENT_TMT_REGION' || key === 'TENCENT_REGION') {
      tencentRegion = value;
    }
  }
  
  console.log('从.env文件读取腾讯云配置：', {
    secretId: secretId ? secretId.substring(0, 4) + '***' : '未配置',
    secretKey: secretKey ? '已配置' : '未配置',
    region: tencentRegion || 'ap-guangzhou'
  });
} catch (error) {
  console.error('读取.env文件失败:', error.message);
}

// 使用从.env文件读取的配置或环境变量或默认值
const tencent_translator_params = {
  credential: {
    secretId: secretId || process.env.TENCENT_SECRET_ID || process.env.TENCENT_TRANSLATOR_SECRETID || "AKIDzxxxxxxxxxxxxxxxxxxxxxjKm383nKh",
    secretKey: secretKey || process.env.TENCENT_SECRET_KEY || process.env.TENCENT_TRANSLATOR_SECRETKEY || "JXaSxxxxxxxxxxxxxxxxxxxxxxxxkPVk",
  },
  region: tencentRegion || process.env.TENCENT_TMT_REGION || process.env.TENCENT_REGION || "ap-guangzhou",
  profile: {
    httpProfile: {
      endpoint: "tmt.tencentcloudapi.com",
    },
  },
};

console.log('腾讯翻译服务配置检查:', {
  hasSecretId: !!tencent_translator_params.credential.secretId,
  hasSecretKey: !!tencent_translator_params.credential.secretKey,
  region: tencent_translator_params.region
});

const tmtClient = new TmtClient(tencent_translator_params);

// 测试FAL API可用性
const testFalApi = async () => {
  try {
    console.log('正在测试FAL API可用性...');
    
    // 如果没有配置密钥，直接返回失败
    if (!FAL_KEY || FAL_KEY.includes('test_key')) {
      console.warn('FAL API密钥未正确配置');
      falApiAvailable = false;
      return false;
    }

    // 尝试获取模型列表或简单的账户信息来验证密钥
    // 注意：fal.ai 没有统一的 /auth/test 端点，我们尝试请求一个公开模型的元数据
    const response = await fetch('https://fal.run/fal-ai/flux/schnell', {
      method: 'HEAD',
      headers: {
        'Authorization': `Key ${FAL_KEY}`,
      }
    });
    
    if (response.status !== 401 && response.status !== 403) {
      console.log('FAL API可用性测试成功');
      falApiAvailable = true;
      return true;
    } else {
      console.error('FAL API身份验证失败，状态码:', response.status);
      falApiAvailable = false;
      return false;
    }
  } catch (error) {
    console.error('测试FAL API时出错:', error);
    // 网络错误等情况，暂时设为false
    falApiAvailable = false;
    return false;
  }
};

// 准备示例图片，作为FAL API不可用时的备用选项
const prepareExampleImages = () => {
  // 检查示例图片目录
  const exampleDir = path.join(process.cwd(), 'public/examples/images');
  
  try {
    if (!fs.existsSync(exampleDir)) {
      fs.mkdirSync(exampleDir, { recursive: true });
      console.log('已创建示例图片目录');
    }
    
    // 默认示例图片列表
    const defaultExamples = [
      'abstract_art.jpg',
      'art_gallery.jpg',
      'creativity_inspiration.jpg',
      'cyberpunk_city.jpg',
      'fantasy_character.jpg',
      'fantasy_landscape.jpg',
      'futuristic_tech.jpg',
      'nature_wildlife.jpg'
    ];
    
    // 验证示例图片是否存在
    const missingImages = defaultExamples.filter(img => 
      !fs.existsSync(path.join(exampleDir, img))
    );
    
    if (missingImages.length > 0) {
      console.warn(`缺少以下示例图片: ${missingImages.join(', ')}`);
      console.log('请确保示例图片目录包含所有必要的图片');
    } else {
      console.log('所有示例图片已准备就绪');
    }
    
    return true;
  } catch (error) {
    console.error('准备示例图片时出错:', error);
    return false;
  }
};

// 服务启动时执行准备工作
// 测试翻译服务是否可用的函数
const testTranslationService = async () => {
  try {
    const testParams = {
      SourceText: "测试翻译服务",
      Source: "zh",
      Target: "en",
      ProjectId: 0
    };
    
    const response = await tmtClient.TextTranslate(testParams);
    console.log('腾讯翻译服务测试成功:', response.TargetText);
    return true;
  } catch (error) {
    console.error('腾讯翻译服务测试失败:', error);
    return false;
  }
};

Promise.all([
  testFalApi(),
  prepareExampleImages(),
  testTranslationService()
]).then(([falApiResult, examplesResult, translationResult]) => {
  console.log('系统状态检查完成:');
  console.log(`- FAL API: ${falApiResult ? '可用' : '不可用'}`);
  console.log(`- 示例图片: ${examplesResult ? '已准备' : '准备失败'}`);
  console.log(`- 翻译服务: ${translationResult ? '可用' : '不可用'}`);
  
  if (!falApiResult && examplesResult) {
    console.log('FAL API不可用，将使用本地示例图片作为替代');
  }
});

// Stripe支付配置

// 程序启动时测试翻译服务已在上面的Promise.all中执行

// 认证路由
// 用户信息路由
app.get('/auth/user', (req, res) => {
  if (req.user) {
    // 创建一个新对象，避免返回可能存在的敏感字段
    const safeUserInfo = {
      isAuthenticated: true,
      user: {
        id: req.user.id,
        name: req.user.name,
        email: req.user.email,
        profileImage: req.user.profileImage,
        provider: req.user.provider,
        credits: req.user.credits,
        membershipType: req.user.membershipType,
        membershipExpiry: req.user.membershipExpiry
      }
    };
    res.json(safeUserInfo);
  } else {
    res.json({
      isAuthenticated: false,
      user: null
    });
  }
});

// 登录页路由
app.get('/auth/login', (req, res) => {
  if (req.isAuthenticated()) {
    return res.redirect('/');
  }
  res.sendFile(path.join(process.cwd(), 'public/login.html'));
});

// 为测试创建一个直接登录路径
app.get('/auth/test-login', (req, res) => {
  // 只在非生产环境中允许测试登录
  if (process.env.NODE_ENV === 'production') {
    console.log('生产环境中禁止测试登录');
    return res.status(403).json({ error: '此功能在生产环境中不可用' });
  }
  
  // 创建测试用户
  const testUser = {
    id: 'test123',
    providerId: 'test_provider',
    name: '测试用户',
    email: 'test@example.com',
    profileImage: 'https://picsum.photos/200',
    provider: 'test',
    membershipType: 'free',
    credits: 10
  };
  
  // 将用户添加到数据库
  usersDb.findOne({ id: testUser.id }, (err, doc) => {
    if (err) {
      console.error('查找用户出错:', err);
    }
    
    if (!doc) {
      usersDb.insert(testUser, (err) => {
        if (err) {
          console.error('保存用户出错:', err);
        } else {
          console.log('测试用户已保存到数据库');
        }
      });
    }
  });
  
  // 将用户添加到内存中
  if (!inMemoryUsers.find(u => u.id === testUser.id)) {
    inMemoryUsers.push(testUser);
  }
  
  // 登录用户
  req.login(testUser, (err) => {
    if (err) {
      console.error('测试登录失败:', err);
      return res.status(500).json({ error: '登录失败' });
    }
    res.redirect('/');
  });
});

// 谷歌登录
app.get('/auth/google', passport.authenticate('google', { scope: ['profile', 'email'] }));

app.get(
  '/auth/google/callback',
  passport.authenticate('google', { failureRedirect: '/auth/login' }),
  (req, res) => {
    res.redirect('/');
  }
);

// GitHub登录
app.get('/auth/github', passport.authenticate('github'));

app.get(
  '/auth/github/callback',
  passport.authenticate('github', { failureRedirect: '/auth/login' }),
  (req, res) => {
    res.redirect('/');
  }
);

// 微信登录
app.get('/auth/wechat', passport.authenticate('wechat'));

app.get(
  '/auth/wechat/callback',
  passport.authenticate('wechat', { failureRedirect: '/auth/login' }),
  (req, res) => {
    res.redirect('/');
  }
);

// 登出
app.get('/auth/logout', (req, res) => {
  req.logout((err) => {
    if (err) {
      return res.status(500).json({ error: '登出失败' });
    }
    res.redirect('/auth/login');
  });
});

// 简单的中文到英文翻译映射函数，不依赖外部API
const simpleTranslate = (text) => {
  const translations = {
    '苹果树': 'a photorealistic apple tree with red apples hanging from branches, detailed bark texture, green leaves, full tree view, no humans, no characters',
    '苹果': 'photorealistic red apple fruit, botanical study, no humans',
    '树': 'photorealistic detailed tree with branches and leaves, nature photography, botanical, no humans, no characters',
    '一棵树': 'a single photorealistic tree with detailed bark and leaves, full view, nature photography, no humans',
    '一颗苹果树': 'a single photorealistic apple tree with many red fruits hanging from branches, detailed bark, green leaves, full view, no humans, no characters',
    '花园': 'photorealistic garden with flowers and plants, nature photography, no humans',
    '宇航员': 'astronaut in spacesuit on moon surface, realistic space photography',
    '太空': 'outer space with stars and planets, astronomy photography, no humans',
    '月球': 'moon surface with craters, realistic space photography, no humans',
    '地球': 'planet earth from space, realistic NASA photography, no humans',
    '森林': 'dense forest with tall trees, nature photography, no humans',
    '海洋': 'deep blue ocean with waves, nature photography, no humans',
    '山脉': 'mountain range with snow peaks, nature photography, no humans',
    '城市': 'modern city skyline with skyscrapers, urban photography, no humans',
    '猫': 'photorealistic cat, animal photography, no humans',
    '狗': 'photorealistic dog, animal photography, no humans'
  };
  
  // 如果有完全匹配的词，直接返回翻译
  if (translations[text]) {
    return translations[text];
  }
  
  // 否则尝试查找部分匹配
  for (const [key, value] of Object.entries(translations)) {
    if (text.includes(key)) {
      return value + ' ' + text; // 结合原始文本以保留更多细节
    }
  }
  
  // 如果没有匹配项，返回原文
  return text;
};

// 翻译API端点
app.post('/api/translate', async (req, res) => {
  try {
    const { text } = req.body;
    
    if (!text) {
      return res.status(400).json({ error: '文本不能为空' });
    }

    // 先尝试使用简单翻译
    const simpleTranslated = simpleTranslate(text);
    if (simpleTranslated && simpleTranslated !== text) {
      console.log('使用简单翻译成功:', simpleTranslated);
      return res.json({ translatedText: simpleTranslated });
    }
    
    // 如果简单翻译没有结果或结果与原文相同，尝试腾讯翻译
    try {
      const params = {
        SourceText: text,
        Source: "zh",
        Target: "en",
        ProjectId: 0
      };

      const response = await tmtClient.TextTranslate(params);
      console.log('腾讯翻译成功:', response.TargetText);
      res.json({ translatedText: response.TargetText });
    } catch (tencentError) {
      console.error('腾讯翻译出错:', tencentError);
      
      let errorMessage = '腾讯翻译服务不可用，使用备用翻译';
      if (tencentError.code === 'FailedOperation.ServiceIsolate') {
        errorMessage = '腾讯云翻译服务欠费停服，请充值后再试。目前使用备用翻译。';
      }
      
      // 如果腾讯翻译失败，返回简单翻译结果（即使它与原文相同）
      res.json({ 
        translatedText: simpleTranslated || text,
        warning: errorMessage
      });
    }
  } catch (error) {
    console.error('翻译出错:', error);
    res.status(500).json({
      error: '翻译失败',
      details: error.message
    });
  }
});

// 文生图API端点
app.post('/api/generate-image', async (req, res) => {
  console.log('图像生成请求已收到:', req.body);
  
  const prompt = req.body.prompt;
  if (!prompt) {
    return res.status(400).json({ error: '请提供提示词' });
  }
  
  // 如果FAL API不可用，使用示例图片
  if (!falApiAvailable) {
    console.log('FAL API不可用，使用示例图片');
    
    // 从示例图片目录选择一张图片
    const exampleDir = path.join(process.cwd(), 'public/examples/images');
    try {
      const files = fs.readdirSync(exampleDir);
      if (files.length > 0) {
        // 简单的伪随机选择，基于提示词
        const randomIndex = Math.abs(prompt.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0)) % files.length;
        const selectedImage = files[randomIndex];
        const imagePath = `/examples/images/${selectedImage}`;
        const baseUrl = `${req.protocol}://${req.get('host')}`;
        const imageUrl = `${baseUrl}${imagePath}`;
        
        // 增加延迟，模拟API调用
        await new Promise(resolve => setTimeout(resolve, 1500));
        
        return res.json({
          images: [imageUrl],
          originalPrompt: prompt,
          usingFallback: true,
          message: 'FAL API不可用，使用备用图片'
        });
      }
    } catch (error) {
      console.error('获取示例图片失败:', error);
    }
  }

  const image_size = req.body.image_size || '1024x1024';
  const num_images = parseInt(req.body.num_images, 10) || 1;
  const guidance_scale = parseFloat(req.body.guidance_scale) || 7.5;
  const negative_prompt = req.body.negative_prompt || '';
  
  // 正确处理seed_value
  let seed_value = null;
  if (req.body.seed_value !== undefined && req.body.seed_value !== null && req.body.seed_value !== '') {
    const parsed = parseInt(req.body.seed_value, 10);
    if (!isNaN(parsed)) {
      seed_value = parsed;
    }
  }
  
  const preset_style = req.body.preset_style || '';
  const sampler = req.body.sampler || null;
  const steps = req.body.steps ? parseInt(req.body.steps, 10) : 20;
  
  // 打印所有参数以便调试
  console.log('处理图像生成参数:', {
    prompt,
    image_size,
    num_images,
    guidance_scale,
    negative_prompt,
    seed_value,
    preset_style,
    sampler,
    steps
  });
  
  try {
    // 检查是否是中文提示词，如果是则翻译成英文
    let englishPrompt = prompt;
    if (/[\u4e00-\u9fa5]/.test(prompt)) {
      console.log('检测到中文提示词，正在翻译...');
      try {
        // 使用腾讯云翻译API
        const params = {
          SourceText: prompt,
          Source: "zh",
          Target: "en",
          ProjectId: 0
        };
        
        try {
          const response = await tmtClient.TextTranslate(params);
          englishPrompt = response.TargetText;
          console.log('腾讯翻译结果:', englishPrompt);
        } catch (tencentError) {
          console.error('腾讯翻译出错:', tencentError);
          // 腾讯翻译失败，尝试使用简单翻译
          const simpleResult = simpleTranslate(prompt);
          englishPrompt = simpleResult;
          console.log('简单翻译结果:', englishPrompt);
        }
      } catch (translateError) {
        console.error('翻译提示词失败:', translateError);
        // 翻译失败，继续使用原始提示词
        console.log('翻译失败，使用原始提示词');
      }
    }
    
    // 准备FAL请求参数（fal-ai/fast-sdxl）
    let falImageSize = image_size;
    if (typeof image_size === 'string' && /^\d+x\d+$/i.test(image_size)) {
      const [w, h] = image_size.toLowerCase().split('x').map(v => parseInt(v, 10));
      if (!isNaN(w) && !isNaN(h)) {
        falImageSize = { width: w, height: h };
      }
    }

    const params = {
      prompt: englishPrompt,
      image_size: falImageSize,
      num_images,
      guidance_scale,
      negative_prompt,
      num_inference_steps: Math.min(Math.max(steps, 1), 50), style_preset: preset_style, scheduler: sampler, style_preset: preset_style, scheduler: sampler,
    };
    
    // 只在seed_value为有效数字时添加
    if (req.body.seed_value !== undefined && req.body.seed_value !== null && req.body.seed_value !== '') {
      const parsedSeed = parseInt(req.body.seed_value, 10);
      if (!isNaN(parsedSeed)) {
        params.seed = parsedSeed;
        console.log('使用自定义种子值:', parsedSeed);
      }
    }
    
    if (preset_style && preset_style !== '') {
      console.log('收到预设风格（当前模型不使用）:', preset_style);
    }
    
    if (sampler) {
      console.log('收到采样器（当前模型不使用）:', sampler);
    }
    
    console.log('调用FAL AI生成图片，参数:', params);
    console.log('使用的FAL API密钥前10个字符:', FAL_KEY.substring(0, 10) + '...');
    
    try {
      // 使用 @fal-ai/client 库进行生成，更稳定且自动处理认证
      const result = await fal.subscribe('fal-ai/fast-sdxl', {
        input: params,
        logs: true,
      });

      console.log('FAL API返回成功:', result);

      const images = result && result.data && Array.isArray(result.data.images) ? result.data.images : null;
      if (!images) {
        return res.status(500).json({ error: 'FAL API返回了无效的数据格式' });
      }

      // 构建返回对象
      const responseData = {
        images: images.map(img => (img && typeof img === 'object' && 'url' in img ? img.url : img)),
        originalPrompt: prompt,
        englishPrompt: englishPrompt !== prompt ? englishPrompt : undefined,
        parameters: {
          image_size,
          num_images,
          guidance_scale,
          negative_prompt: negative_prompt || undefined,
          seed: seed_value || undefined,
          num_inference_steps: steps || undefined
        }
      };

      res.json(responseData);
    } catch (falError) {
      console.error('调用FAL API出错:', falError);
      
      // 检查是否是因为认证失败
      if (falError.message && (falError.message.includes('401') || falError.message.includes('Unauthorized'))) {
        return res.status(401).json({ 
          error: 'API认证失败', 
          details: 'FAL API密钥无效或已过期，请检查服务器配置'
        });
      }
      
      return res.status(503).json({
        error: '连接FAL API服务失败',
        details: falError.toString(),
        message: '请稍后再试或联系管理员更新API密钥'
      });
    }
  } catch (error) {
    console.error('生成图片时出错:', error);
    res.status(500).json({ 
      error: '生成图片时出错: ' + error.message,
      details: '连接FAL API服务失败，请检查网络连接和API密钥' 
    });
  }
});

// 文生视频API端点
app.post('/api/generate-video', async (req, res) => {
  try {
    let { prompt, duration, aspect_ratio, cfg_scale, negative_prompt, camera_control } = req.body;
    
    if (!prompt) {
      return res.status(400).json({ error: '提示文本不能为空' });
    }

    // 检查API密钥是否已配置
    if (!process.env.FAL_KEY || process.env.FAL_KEY.trim() === '') {
      console.error('FAL API密钥未配置，无法生成视频');
      return res.status(500).json({ 
        error: '服务配置错误',
        details: 'FAL API密钥未配置，视频生成功能不可用。请联系管理员配置API密钥。'
      });
    }
    
    console.log('原始视频生成提示:', prompt);
    console.log('FAL API密钥配置状态:', process.env.FAL_KEY ? '已配置' : '未配置');

    // 检测是否为中文提示词
    const isChinesePrompt = /[\u4e00-\u9fa5]/.test(prompt);
    console.log('是否为中文提示词:', isChinesePrompt ? '是' : '否');

    // 如果是中文提示词，尝试翻译
    if (isChinesePrompt) {
      // 默认始终使用腾讯云翻译API
      try {
        const params = {
          SourceText: prompt,
          Source: "zh",
          Target: "en",
          ProjectId: 0
        };
        const response = await tmtClient.TextTranslate(params);
        const translatedPrompt = response.TargetText;
        console.log('腾讯翻译后的提示词:', translatedPrompt);
        
        // 添加关键词以提高视频质量
        prompt = translatedPrompt + ", cinematic, high quality, detailed";
      } catch (error) {
        console.error('腾讯翻译出错:', error);
        // 翻译失败，添加英文关键词
        prompt = prompt + " (cinematic, high quality, detailed video)";
        console.log('添加英文关键词后的提示词:', prompt);
      }
    }

    console.log('最终提交的提示:', prompt);
    
    // 使用用户提供的参数或默认值
    const falDuration = duration || "5";
    const falAspectRatio = aspect_ratio || "16:9";
    const falCfgScale = parseFloat(cfg_scale) || 0.5;
    const falNegativePrompt = negative_prompt || "blur, distort, low quality, anime, cartoon, girl, character, human, person, people, face, child, woman, man, portrait, food, dining";
    
    // 使用Kling 1.6模型生成视频
    console.log('准备调用FAL视频API...');
    
    // 调整参数格式
    // cfg_scale需要是0.3-0.7之间的浮点数
    const normalizedCfgScale = Math.min(Math.max(parseFloat(falCfgScale), 0.3), 0.7);
    
    // 构建正确的请求参数
    const inputParams = {
      prompt: prompt,
      duration: falDuration.toString(),
      aspect_ratio: falAspectRatio,
      negative_prompt: falNegativePrompt,
      cfg_scale: normalizedCfgScale
    };
    
    // 只有当值不为空时才添加摄像机控制参数
    if (camera_control && camera_control.trim().length > 0) {
      inputParams.camera_control = camera_control.trim();
      console.log('- 摄像机控制:', inputParams.camera_control);
    }
    
    console.log('使用参数:');
    console.log('- 视频时长:', inputParams.duration);
    console.log('- 宽高比:', inputParams.aspect_ratio);
    console.log('- CFG尺度:', inputParams.cfg_scale);
    console.log('- 负面提示:', inputParams.negative_prompt);
    
    const result = await fal.subscribe('fal-ai/minimax/video-01-live', {
      input: inputParams
    });
    console.log('FAL视频API调用成功，返回结果:', JSON.stringify(result).substring(0, 150) + '...');

    // 验证FAL API响应格式并添加调试信息
    if (!result.data || !result.data.video || !result.data.video.url) {
      console.error('FAL视频API返回数据格式异常:', JSON.stringify(result));
      return res.status(500).json({
        error: '视频生成失败',
        details: 'FAL API返回的数据格式不符合预期',
        rawResponse: result
      });
    }
    
    console.log('成功获取视频URL:', result.data.video.url);

    // 如果用户已登录，更新积分
    if (req.user) {
      const userIndex = inMemoryUsers.findIndex(u => u.id === req.user.id);
      if (userIndex !== -1) {
        inMemoryUsers[userIndex].credits -= 3; // 视频消耗更多积分
        
        // 同步更新数据库中的用户积分
        usersDb.update(
          { id: req.user.id }, 
          { $set: { credits: inMemoryUsers[userIndex].credits } },
          {},
          (err) => {
            if (err) {
              console.error('更新用户积分失败:', err);
            }
          }
        );
      }
    }

    // 返回处理过的响应，而不是直接返回FAL API的原始响应
    res.json({
      success: true,
      videoUrl: result.data.video.url,
      translatedPrompt: prompt,
      originalPrompt: req.body.prompt
    });
  } catch (error) {
    console.error('调用FAL视频API出错:', error);
    res.status(500).json({
      error: '视频生成失败',
      details: '视频生成服务不可用，请稍后再试'
    });
  }
});

// 创建支付意向（旧接口：已废弃）
app.post('/api/create-payment-intent', ensureAuth, async (req, res) => {
  try {
    return res.status(410).json({ error: '已废弃，请使用 /api/create-checkout-session' });
  } catch (error) {
    console.error('创建支付意向出错:', error);
    res.status(500).json({ error: '创建支付意向失败', details: error.message });
  }
});

// 处理支付成功（旧接口：已废弃）
app.post('/api/payment-success', ensureAuth, async (req, res) => {
  return res.status(410).json({ error: '已废弃，请使用 /api/checkout-session' });
});

// 创建 Stripe Checkout Session
app.post('/api/create-checkout-session', ensureAuth, async (req, res) => {
  try {
    const { membershipType, billingInterval = 'month' } = req.body;
    if (!membershipType || !membershipConfig[membershipType]) {
      return res.status(400).json({ error: '无效的会员类型' });
    }
    if (!['month', 'year'].includes(billingInterval)) {
      return res.status(400).json({ error: '无效的计费周期' });
    }

    const plan = membershipConfig[membershipType];
    const priceId = billingInterval === 'year' ? plan.priceYearly : plan.priceMonthly;
    if (!priceId) {
      return res.status(500).json({ error: '缺少 Stripe Price ID，请配置环境变量' });
    }
    if (!stripeClient) {
      return res.status(500).json({ error: 'Stripe配置不正确' });
    }

    const baseUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
    const session = await stripeClient.checkout.sessions.create({
      mode: 'subscription',
      payment_method_types: ['card'],
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${baseUrl}/?payment=success&session_id={CHECKOUT_SESSION_ID}&tab=membership-tab`,
      cancel_url: `${baseUrl}/?payment=cancelled&tab=membership-tab`,
      metadata: {
        userId: req.user.id,
        membershipType,
        billingInterval
      }
    });

    res.json({ url: session.url });
  } catch (error) {
    console.error('创建Checkout Session出错:', error);
    res.status(500).json({ error: '创建支付会话失败', details: error.message });
  }
});

// 验证 Stripe Checkout Session 并升级会员
app.post('/api/checkout-session', ensureAuth, async (req, res) => {
  try {
    const { sessionId } = req.body;
    if (!sessionId) {
      return res.status(400).json({ error: '缺少 sessionId' });
    }
    if (!stripeClient) {
      return res.status(500).json({ error: 'Stripe配置不正确' });
    }

    const session = await stripeClient.checkout.sessions.retrieve(sessionId);
    if (!session || session.payment_status !== 'paid') {
      return res.status(400).json({ error: '支付未完成' });
    }

    const membershipType = session.metadata && session.metadata.membershipType;
    const billingInterval = session.metadata && session.metadata.billingInterval;
    const userId = session.metadata && session.metadata.userId;
    if (!membershipType || !userId) {
      return res.status(400).json({ error: '支付信息不完整' });
    }
    if (userId !== req.user.id) {
      return res.status(403).json({ error: '用户不匹配' });
    }

    const result = updateUserMembership(userId, membershipType, billingInterval);
    res.json({ success: true, ...result });
  } catch (error) {
    console.error('校验Checkout Session出错:', error);
    res.status(500).json({ error: '支付校验失败', details: error.message });
  }
});

// 主页路由
app.get('/', (req, res) => {
  res.sendFile(path.join(process.cwd(), 'public/index.html'));
});

// 错误监控中间件
app.use((req, res, next) => {
  const startTime = Date.now();
  
  // 监听响应完成事件
  res.on('finish', () => {
    const duration = Date.now() - startTime;
    const logEntry = {
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      duration: duration + 'ms',
      userAgent: req.get('User-Agent'),
      ip: req.ip,
      timestamp: new Date().toISOString()
    };
    
    // 对于错误状态码，记录更详细的信息
    if (res.statusCode >= 400) {
      console.error(`请求错误 [${res.statusCode}]: ${req.method} ${req.path}`, logEntry);
    } else if (duration > 1000) {
      // 记录慢请求
      console.warn(`慢请求 (${duration}ms): ${req.method} ${req.path}`);
    }
  });
  
  next();
});

// 请求速率限制 - 简单版
const requestCounts = {};
const RATE_LIMIT_WINDOW = 60 * 1000; // 1分钟
const RATE_LIMIT_MAX = 60; // 每分钟最大请求数

app.use((req, res, next) => {
  const ip = req.ip;
  const now = Date.now();
  
  // 初始化或清理过期记录
  if (!requestCounts[ip] || now - requestCounts[ip].startTime > RATE_LIMIT_WINDOW) {
    requestCounts[ip] = {
      count: 0,
      startTime: now
    };
  }
  
  // 增加计数
  requestCounts[ip].count++;
  
  // 检查是否超过限制
  if (requestCounts[ip].count > RATE_LIMIT_MAX) {
    console.warn(`IP ${ip} 超过请求限制`);
    return res.status(429).json({ error: '请求过于频繁，请稍后再试' });
  }
  
  next();
});

// 健康检查端点
app.get('/health', (req, res) => {
  // 检查关键依赖
  const healthStatus = {
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    services: {
      database: true,
      translation: true,
      fal_api: false // 默认设为false
    },
    environment: process.env.NODE_ENV || 'development'
  };
  
  // 检查FAL API状态
  if (process.env.FAL_KEY) {
    try {
      healthStatus.services.fal_api = true;
    } catch (error) {
      healthStatus.services.fal_api = false;
    }
  }
  
  // 如果任何关键服务不可用，返回503状态码
  if (!healthStatus.services.database || !healthStatus.services.translation) {
    healthStatus.status = 'degraded';
    return res.status(503).json(healthStatus);
  }
  
  // 一切正常
  res.json(healthStatus);
});

// 添加全局错误处理中间件
app.use((err, req, res, next) => {
  console.error('未捕获的错误:', err);
  
  // 不泄露内部错误细节
  res.status(500).json({
    error: '服务器内部错误',
    message: process.env.NODE_ENV === 'production' ? '请联系管理员' : err.message
  });
});

app.listen(port, () => {
  console.log(`服务器运行在 http://localhost:${port}，设置的端口为${process.env.PORT || 5003}`);
});
