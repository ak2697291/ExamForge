import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR } from './env.mjs';

const EXAMS_DIR = path.join(ROOT_DIR, 'config', 'exams');
const THEORY_DIR = path.join(ROOT_DIR, 'data', 'theory');
const QUESTIONS_DIR = path.join(ROOT_DIR, 'data', 'questions');

let cachedIndex = null;
const cachedExams = new Map();

export function getExamRegistry() {
  if (!cachedIndex) {
    const indexPath = path.join(EXAMS_DIR, 'index.json');
    cachedIndex = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
  }
  return cachedIndex;
}

export function listExams() {
  const reg = getExamRegistry();
  return reg.exams.map((entry) => {
    const cfg = loadExamConfig(entry.id);
    return {
      id: cfg.id,
      name: cfg.name,
      nameHi: cfg.nameHi,
      conductingBody: cfg.conductingBody,
      subjectCode: cfg.subjectCode,
      advtReference: cfg.advtReference,
      status: entry.status,
      track: entry.track || cfg.track || 'uptgt',
      badge: entry.badge,
      examPattern: cfg.examPattern,
      sectionCount: cfg.sections.length,
      subjectCount: cfg.sections.reduce((a, s) => a + s.subjects.length, 0),
      topicCount: cfg.sections.reduce(
        (a, s) => a + s.subjects.reduce((b, sub) => b + sub.topics.length, 0),
        0
      ),
    };
  });
}

export function loadExamConfig(examId) {
  if (cachedExams.has(examId)) return cachedExams.get(examId);
  const reg = getExamRegistry();
  const entry = reg.exams.find((e) => e.id === examId);
  if (!entry) {
    throw new Error(`Unknown examId: ${examId}`);
  }
  const fullPath = path.join(EXAMS_DIR, entry.configFile);
  const cfg = JSON.parse(fs.readFileSync(fullPath, 'utf8'));

  // Build fast lookup maps
  const subjectMap = new Map();
  const topicMap = new Map();
  const sectionMap = new Map();

  for (const sec of cfg.sections) {
    sectionMap.set(sec.id, sec);
    for (const sub of sec.subjects) {
      subjectMap.set(sub.id, { ...sub, sectionId: sec.id, sectionName: sec.name, sectionNameHi: sec.nameHi });
      for (const topic of sub.topics) {
        topicMap.set(topic.id, {
          ...topic,
          subjectId: sub.id,
          subjectName: sub.name,
          subjectNameHi: sub.nameHi,
          sectionId: sec.id,
          sectionName: sec.name,
        });
      }
    }
  }

  cfg._lookups = { sectionMap, subjectMap, topicMap };
  cachedExams.set(examId, cfg);
  return cfg;
}

export function getTheoryDir(examId) {
  return path.join(THEORY_DIR, examId);
}

export function getQuestionsDir(examId) {
  return path.join(QUESTIONS_DIR, examId);
}

export function loadTheoryForExam(examId) {
  const dir = getTheoryDir(examId);
  if (!fs.existsSync(dir)) return {};
  const result = {};
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith('.json')) continue;
    try {
      const data = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
      if (data.subjectId) result[data.subjectId] = data;
    } catch {
      // ignore corrupted file
    }
  }
  return result;
}

export function loadTopicTheory(examId, subjectId, topicId) {
  const filePath = path.join(getTheoryDir(examId), `${subjectId}.json`);
  if (!fs.existsSync(filePath)) return null;
  try {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!topicId) return data;
    return (data.topics || []).find((t) => t.topicId === topicId) || null;
  } catch {
    return null;
  }
}
