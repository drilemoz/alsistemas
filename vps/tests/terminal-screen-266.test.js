import test from 'node:test'
import assert from 'node:assert/strict'
import '../public/terminal-screen.js'
const Screen=globalThis.ALTerminalScreen
const line=(s,y)=>s.grid[y].map(c=>c.ch).join('').trimEnd()
test('ANSI fragmentado, cor, RGB, reset, retorno de carro e edição',()=>{
  const s=new Screen(20,10);s.write('hello\r\x1b[');s.write('31mX\x1b[38;2;1;2;3mY\x1b[0mZ');assert.equal(line(s,0),'XYZlo');assert.equal(s.grid[0][0].fg,'#ed7777');assert.equal(s.grid[0][1].fg,'rgb(1,2,3)');assert.equal(s.grid[0][2].fg,null)
  s.write('\x1b[2;1Habcdef\x1b[2;3H\x1b[2P');assert.equal(line(s,1),'abef');s.write('\x1b[2K');assert.equal(line(s,1),'')
})
test('alternate screen restores main, cursor, application arrows and scroll regions',()=>{
  const s=new Screen(20,10);s.write('shell\x1b[?1049h\x1b[2J\x1b[Htop\x1b[?1h');assert.equal(line(s,0),'top');assert.equal(s.key('ArrowUp'),'\x1bOA');s.write('\x1b[2;4r\x1b[4;1Hbottom\r\nnext');assert.equal(line(s,2),'bottom');assert.equal(line(s,3),'next');s.write('\x1b[?1l\x1b[?1049l');assert.equal(line(s,0),'shell');assert.equal(s.key('ArrowUp'),'\x1b[A')
})
test('OSC and DCS cannot become visible or trigger actions, including split terminator',()=>{
 const s=new Screen(20,10);s.write('A\x1b]52;c;PAY');s.write('LOAD\x1b');s.write('\\B\x1bPevil\x1b\\C\x9durl\x07D');assert.equal(s.text(),'ABCD');s.write('<script>');assert.match(s.text(),/<script>/)
})
test('history bounded and resize resets geometry; wrapping and accents',()=>{
 const s=new Screen(20,10);s.write('ação\r\n');assert.equal(line(s,0),'ação');for(let i=0;i<530;i++)s.write('row\r\n');assert.equal(s.history.length,500);s.resize(30,12);assert.equal(s.grid.length,12);assert.equal(s.grid[0].length,30);assert.equal(s.history.length,0)
})
test('special keys and erase modes',()=>{
 const s=new Screen(20,10);s.write('12345\x1b[3D\x1b[0K');assert.equal(line(s,0),'12');assert.equal(s.key('F4'),'\x1bOS');assert.equal(s.key('Delete'),'\x1b[3~');assert.equal(s.key('Tab'),'\t')
})
