// Что охотник рассылает о себе 12 раз в секунду: индексы в массиве состояния.
export const S = { X: 0, Y: 1, Z: 2, YAW: 3, PITCH: 4, SPEED: 5, TOOL: 6, FLAGS: 7, HP: 8, NOISE: 9, VIS: 10, SCENT: 11 };
// TOOL — что в руках; NOISE, VIS, SCENT — насколько охотника слышно, видно и чуять (×100): по ним зверь его замечает
export const TOOL = { rifle: 0, bino: 1, call: 2 };
export const TOOL_ID = ['rifle', 'bino', 'call'];
export const FLAG = { crouch: 1, aim: 2, perch: 4, down: 8, use: 16 }; // use — смотрит в бинокль или трубит в манок
// метки охотников на карте, в списке и над головой: цвет по номеру места
export const MARKS = [
  { color: '#b6f23c' }, { color: '#ffc93c' }, { color: '#ff7a45' }, { color: '#5cd6ff' },
  { color: '#c59bff' }, { color: '#ff7fb5' }, { color: '#f4f1e4' }, { color: '#4fe0b8' }
];
export const markColor = (slot) => MARKS[((slot % MARKS.length) + MARKS.length) % MARKS.length].color;
