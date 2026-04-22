/**
 * 腾讯云翻译服务模块
 * 提供中英文互译功能
 */

const tencentcloud = require('tencentcloud-sdk-nodejs');
const TmtClient = tencentcloud.tmt.v20180321.Client;
const config = require('./config');

// 创建翻译客户端实例
const createTmtClient = () => {
  const clientConfig = {
    credential: {
      secretId: config.TENCENT_SECRET_ID,
      secretKey: config.TENCENT_SECRET_KEY
    },
    region: config.TENCENT_TMT_REGION,
    profile: {
      httpProfile: {
        endpoint: config.TENCENT_TMT_ENDPOINT,
      },
    },
  };
  
  return new TmtClient(clientConfig);
};

// 翻译客户端实例
const client = createTmtClient();

/**
 * 将文本从源语言翻译到目标语言
 * @param {string} text - 要翻译的文本
 * @param {string} source - 源语言代码，例如 "zh" 表示中文，"en" 表示英文
 * @param {string} target - 目标语言代码，例如 "zh" 表示中文，"en" 表示英文
 * @returns {Promise<string>} - 翻译后的文本
 */
const translateText = async (text, source, target) => {
  // 如果文本为空，直接返回
  if (!text || text.trim() === '') {
    return text;
  }
  
  try {
    const params = {
      SourceText: text,
      Source: source || config.DEFAULT_SOURCE_LANG,
      Target: target || config.DEFAULT_TARGET_LANG,
      ProjectId: 0
    };
    
    const result = await client.TextTranslate(params);
    return result.TargetText;
  } catch (error) {
    console.error("翻译失败:", error);
    // 如果API调用失败，返回原文
    return text;
  }
};

/**
 * 将中文翻译为英文
 * @param {string} text - 中文文本
 * @returns {Promise<string>} - 翻译后的英文文本
 */
const translateToEnglish = (text) => {
  return translateText(text, "zh", "en");
};

/**
 * 将英文翻译为中文
 * @param {string} text - 英文文本
 * @returns {Promise<string>} - 翻译后的中文文本
 */
const translateToChinese = (text) => {
  return translateText(text, "en", "zh");
};

/**
 * 批量翻译多个文本
 * @param {string[]} texts - 要翻译的文本数组
 * @param {string} source - 源语言代码
 * @param {string} target - 目标语言代码
 * @returns {Promise<string[]>} - 翻译后的文本数组
 */
const batchTranslate = async (texts, source, target) => {
  if (!Array.isArray(texts) || texts.length === 0) {
    return [];
  }
  
  // 过滤掉空文本
  const validTexts = texts.filter(text => text && text.trim() !== '');
  
  // 创建翻译承诺数组
  const promises = validTexts.map(text => translateText(text, source, target));
  
  // 并行执行所有翻译请求
  return Promise.all(promises);
};

// 导出函数
module.exports = {
  translateText,
  translateToEnglish,
  translateToChinese,
  batchTranslate
};

// 如果直接运行该文件，则执行测试
if (require.main === module) {
  const testTranslation = async () => {
    try {
      // 测试中译英
      const englishText = await translateToEnglish("你好，这是一个翻译测试");
      console.log("中译英:", englishText);
      
      // 测试英译中
      const chineseText = await translateToChinese("Hello, this is a translation test");
      console.log("英译中:", chineseText);
      
      // 测试批量翻译
      const batchResults = await batchTranslate([
        "这是第一句中文",
        "这是第二句中文",
        "这是第三句中文"
      ], "zh", "en");
      console.log("批量翻译结果:", batchResults);
    } catch (error) {
      console.error("测试失败:", error);
    }
  };
  
  testTranslation();
} 