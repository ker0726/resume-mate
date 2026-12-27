// 每套内置模板的版式与配色，按模板 id 映射；导出与缩略图共用
export const TEMPLATE_STYLES = {
  internship: { layout: 'classic', accent: '#C9432E', ink: '#2f2a26', rail: '#FBF3EE' },
  'internship-b': { layout: 'sidebar', accent: '#1F4E5F', ink: '#243038', rail: '#1F3A45' },
  'internship-c': { layout: 'band', accent: '#B4553A', ink: '#2f2a26', rail: '#F8EFE8' },

  campus: { layout: 'band', accent: '#2F6B5E', ink: '#22302C', rail: '#EDF4F1' },
  'campus-b': { layout: 'twocol', accent: '#245A50', ink: '#22302C', rail: '#F1F6F4' },
  'campus-c': { layout: 'classic', accent: '#3A4A5A', ink: '#28313A', rail: '#F4F6F8' },

  club: { layout: 'card', accent: '#D97742', ink: '#33291F', rail: '#FDF2E9' },
  'club-b': { layout: 'band', accent: '#C2613C', ink: '#33291F', rail: '#FBEFE7' },
  'club-c': { layout: 'timeline', accent: '#8A5A44', ink: '#33291F', rail: '#F9F1EB' },

  lab: { layout: 'classic', accent: '#4A5E8C', ink: '#262C38', rail: '#F1F3F8' },
  'lab-b': { layout: 'twocol', accent: '#3C4E77', ink: '#262C38', rail: '#EFF2F8' },
  'lab-c': { layout: 'sidebar', accent: '#2E3A52', ink: '#262C38', rail: '#27303F' },

  project: { layout: 'twocol', accent: '#7A5A9E', ink: '#2B2436', rail: '#F5F1FA' },
  'project-b': { layout: 'card', accent: '#6A4E8C', ink: '#2B2436', rail: '#F6F1FB' },
  'project-c': { layout: 'timeline', accent: '#554B7C', ink: '#2B2436', rail: '#F4F1F9' },

  postgrad: { layout: 'classic', accent: '#8C4A5E', ink: '#33262B', rail: '#FBF1F4' },
  'postgrad-b': { layout: 'sidebar', accent: '#7A3F52', ink: '#33262B', rail: '#4A2733' },
  'postgrad-c': { layout: 'timeline', accent: '#9A5A3C', ink: '#33262B', rail: '#FBF2EC' }
}

export const getTemplateStyle = (id, accent) => ({
  layout: 'classic',
  ink: '#2f2a26',
  rail: '#F7F3EE',
  ...(TEMPLATE_STYLES[id] || {}),
  accent: (TEMPLATE_STYLES[id] || {}).accent || accent || '#C9432E'
})
