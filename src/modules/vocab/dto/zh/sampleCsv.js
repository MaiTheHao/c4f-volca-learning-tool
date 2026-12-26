import { buildZhCsvText } from './schema.js';

// CSV mẫu ZH: đúng header ZH + 5 từ hợp lệ (có examplePinyin), import được ngay.
export const ZH_SAMPLE_CSV = buildZhCsvText([
  {
    word: '你好',
    pinyin: 'nǐ hǎo',
    pos: 'phrase',
    meaning: 'chào bạn; xin chào',
    example: '你好！你好吗？',
    examplePinyin: 'Nǐ hǎo! Nǐ hǎo ma?',
    sub: 'chào hỏi'
  },
  {
    word: '谢谢',
    pinyin: 'xièxie',
    pos: 'verb',
    meaning: 'cảm ơn',
    example: '谢谢你的帮助。',
    examplePinyin: 'Xièxie nǐ de bāngzhù.',
    sub: 'cảm tạ'
  },
  {
    word: '学习',
    pinyin: 'xuéxí',
    pos: 'verb',
    meaning: 'học tập',
    example: '我在学习中文。',
    examplePinyin: 'Wǒ zài xuéxí Zhōngwén.',
    sub: 'học'
  },
  {
    word: '中国',
    pinyin: 'Zhōngguó',
    pos: 'noun',
    meaning: 'Trung Quốc',
    example: '中国很大。',
    examplePinyin: 'Zhōngguó hěn dà.',
    sub: 'đất nước'
  },
  {
    word: '爱',
    pinyin: 'ài',
    pos: 'verb',
    meaning: 'yêu',
    example: '我爱你。',
    examplePinyin: 'Wǒ ài nǐ.',
    sub: 'yêu thương'
  }
]);
