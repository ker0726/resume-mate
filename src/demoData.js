export const DEMO_RESULT = {
  matches: [
    {
      matchScore: 88,
      jd_requirement: '具备数据分析与结果量化能力',
      evidence: '数学建模竞赛省级二等奖：负责数据清洗与模型实现，全省前 15%',
      gap: '缺少业务指标口径的说明',
      rewrite: '独立完成数据清洗与建模，方案在全省前 15% 队伍中获省级二等奖'
    },
    {
      matchScore: 72,
      jd_requirement: '能独立推进项目并协调多方',
      evidence: '省级大创乡村教育调研：走访 5 所学校、访谈 18 人，报告被项目组采纳',
      gap: '未体现跨团队沟通的具体做法',
      rewrite: '主导 5 所学校调研，完成 18 人次访谈，产出报告被项目组直接采纳'
    },
    {
      matchScore: 56,
      jd_requirement: '具备活动策划与执行经验',
      evidence: '迎新晚会舞台统筹：统筹 12 个节目，晚会按计划完成无事故',
      gap: '缺少突发情况处理细节',
      rewrite: '统筹 12 个节目与后台衔接，零事故完成整场晚会'
    }
  ],
  questions: [
    {
      experience_id: 7,
      question: '这次调研中，你具体是如何协调学校与项目组之间的沟通的？'
    },
    {
      experience_id: 9,
      question: '晚会现场有没有出现突发状况？你当时是怎么处理的？'
    }
  ]
}

export const DEMO_EXPERIENCES = [
  {
    id: 1,
    title: '校园读书会发起与运营',
    category: 'hobby',
    tags: ['组织策划', '沟通表达'],
    situation: '学校缺少稳定的深度阅读交流场景',
    action: '发起读书会并负责选题、场地与主持',
    result: '连续运营一学期，形成固定参与群体',
    metrics: '累计 12 期，固定参与 30 人',
    feelings: '第一次主持时手心全是汗，但看到大家认真讨论，突然觉得这件事值得一直做下去。',
    file_url: null,
    proofs: [{ url: null, name: '证明材料示例.png' }],
    detail_notes: '',
    created_at: '2026-09-01T10:00:00.000Z',
    updated_at: '2026-09-01T10:00:00.000Z'
  },
  {
    id: 2,
    title: '数学建模竞赛省级二等奖',
    category: 'competition',
    tags: ['技术实现', '抗压能力'],
    situation: '三天三夜完成建模、求解与论文写作',
    action: '负责数据清洗与模型实现',
    result: '获省级二等奖',
    metrics: '全省前 15%',
    feelings: '最后一晚几乎没合眼，交完论文那一刻又困又兴奋，第一次真切感受到坚持的重量。',
    file_url: null,
    proofs: [{ url: null, name: '证明材料示例.png' }],
    detail_notes: '',
    created_at: '2026-08-12T10:00:00.000Z',
    updated_at: '2026-08-12T10:00:00.000Z'
  },
  {
    id: 3,
    title: '校园马拉松志愿者',
    category: 'practice',
    tags: ['团队协作', '组织策划'],
    situation: '校运会马拉松需要沿途补给与引导',
    action: '负责 5 公里补给点的物资分配与秩序维护',
    result: '全程无物资短缺，选手反馈良好',
    metrics: '服务参赛者 400 余人',
    feelings: '嗓子喊哑了，但听到选手说谢谢时，觉得站在路边一整天也很值得。',
    file_url: null,
    proofs: [{ url: null, name: '证明材料示例.png' }],
    detail_notes: '',
    created_at: '2026-07-20T10:00:00.000Z',
    updated_at: '2026-07-20T10:00:00.000Z'
  },
  {
    id: 4,
    title: '2025-2026 学年综合绩点',
    category: 'study',
    tags: ['学习能力', '成果量化'],
    situation: '专业课难度提升，需要兼顾竞赛与课程',
    action: '制定每周复盘计划并整理错题',
    result: '学年综合绩点保持专业前列',
    metrics: '绩点 3.8/4.0',
    feelings: '期末周很焦虑，但看到成绩单时，觉得那些早起自习的早晨都有了答案。',
    file_url: null,
    proofs: [{ url: null, name: '证明材料示例.png' }],
    detail_notes: '',
    created_at: '2026-06-30T10:00:00.000Z',
    updated_at: '2026-06-30T10:00:00.000Z'
  },
  {
    id: 5,
    title: '暑期前端开发实习',
    category: 'internship',
    tags: ['技术实现', '团队协作'],
    situation: '实习团队需要快速交付活动落地页',
    action: '使用 React 完成页面搭建与接口联调',
    result: '按时上线并通过验收',
    metrics: '独立完成 6 个页面模块',
    feelings: '第一次把自己写的代码交给真实用户，紧张又自豪，也明白了细节有多重要。',
    file_url: null,
    proofs: [{ url: null, name: '证明材料示例.png' }],
    detail_notes: '',
    created_at: '2026-08-25T10:00:00.000Z',
    updated_at: '2026-08-25T10:00:00.000Z'
  },
  {
    id: 6,
    title: '商业精英挑战赛国家一等奖',
    category: 'competition',
    tags: ['创新思维', '成果量化'],
    situation: '校赛要求在两周内完成商业计划与路演',
    action: '负责用户调研与商业模型测算',
    result: '获校赛一等奖并进入省赛',
    metrics: '回收有效问卷 320 份',
    feelings: '路演前一夜还在改 PPT，上台看到评委点头时，所有疲惫一下子散了。',
    file_url: null,
    proofs: [{ url: null, name: '证明材料示例.png' }],
    detail_notes: '',
    created_at: '2026-05-18T10:00:00.000Z',
    updated_at: '2026-05-18T10:00:00.000Z'
  },
  {
    id: 7,
    title: '省级大创乡村教育调研',
    category: 'project',
    tags: ['数据分析', '沟通表达'],
    situation: '乡村学校师资与课程资源分布不均',
    action: '设计问卷并完成访谈与数据整理',
    result: '形成调研报告，被项目组采纳',
    metrics: '走访 5 所学校，访谈 18 人',
    feelings: '走进教室那一刻才真正理解“差距”两个字，也更想把手里的调研做扎实。',
    file_url: null,
    proofs: [{ url: null, name: '证明材料示例.png' }],
    detail_notes: '',
    created_at: '2026-04-10T10:00:00.000Z',
    updated_at: '2026-04-10T10:00:00.000Z'
  },
  {
    id: 8,
    title: '摄影社秋季外拍负责人',
    category: 'hobby',
    tags: ['组织策划', '领导力'],
    situation: '社团需要组织一次秋季主题外拍',
    action: '规划路线、分组并负责现场协调',
    result: '活动顺利完成并产出作品集',
    metrics: '参与 35 人，产出 80 余张作品',
    feelings: '天没亮就出发，看到大家拍到满意照片时的笑，比自己的作品还开心。',
    file_url: null,
    proofs: [{ url: null, name: '证明材料示例.png' }],
    detail_notes: '',
    created_at: '2026-10-15T10:00:00.000Z',
    updated_at: '2026-10-15T10:00:00.000Z'
  },
  {
    id: 9,
    title: '迎新晚会舞台统筹',
    category: 'practice',
    tags: ['组织策划', '抗压能力'],
    situation: '晚会节目多、排练时间紧张',
    action: '负责节目顺序、道具与后台衔接',
    result: '晚会按计划完成，无演出事故',
    metrics: '统筹 12 个节目',
    feelings: '后台一片混乱时反而冷静下来，谢幕那一刻整个人瘫在椅子上，却特别满足。',
    file_url: null,
    proofs: [{ url: null, name: '证明材料示例.png' }],
    detail_notes: '',
    created_at: '2026-09-28T10:00:00.000Z',
    updated_at: '2026-09-28T10:00:00.000Z'
  },
  {
    id: 10,
    title: '校园夜跑 100 公里',
    category: 'sports',
    tags: ['抗压能力', '成果量化'],
    situation: '想改善久坐带来的体力下降',
    action: '坚持每周三次夜跑并记录配速',
    result: '完成连续三个月跑步计划',
    metrics: '累计 100 公里',
    feelings: '从跑两圈就喘到能跑五公里，第一次发现身体真的会记住每一次坚持。',
    file_url: null,
    proofs: [{ url: null, name: '证明材料示例.png' }],
    detail_notes: '',
    created_at: '2026-11-02T10:00:00.000Z',
    updated_at: '2026-11-02T10:00:00.000Z'
  }
]
