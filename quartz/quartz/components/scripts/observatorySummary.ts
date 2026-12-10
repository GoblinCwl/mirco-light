// Shared by the initial markup and the live dashboard.
export const observatorySummary = [
  {key: 'services', label: '运行服务', path: 'M3 4h14v5H3z M3 11h14v5H3z M6 6.5h1 M6 13.5h1'},
  {key: 'friendInspection', label: '友链巡检', path: 'M8 12l4-4 M7 9l-2 2a3 3 0 0 0 4 4l2-2 M9 7l2-2a3 3 0 0 1 4 4l-2 2'},
  {key: 'mp', label: '内存使用', path: 'M2 5h16v9H2z M5 8h3v3H5z M12 8h3v3h-3z M5 14v2 M8 14v2 M12 14v2 M15 14v2'},
  {key: 'dp', label: '磁盘使用', path: 'M3 11l2-7h10l2 7 M3 11h14v5H3z M13 13.5h1'},
] as const
