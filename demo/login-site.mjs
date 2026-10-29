// Tiny fake website with a login form, for trying autofill and the save prompt locally.
// Run: node demo/login-site.mjs  ->  http://localhost:5500
import http from 'node:http';

http
  .createServer((req, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    if (req.method === 'POST') return res.writeHead(302, { location: '/ok' }).end();
    if (req.url === '/ok') return res.end('<h1>Đăng nhập thành công</h1><a href="/">Quay lại</a>');
    res.end(`<h1>Demo site</h1>
      <p style="max-width:560px;color:#555">Đây là một <b>website giả</b> (giống Facebook, Gmail...) để thử tự điền.
        Form bên dưới là đăng nhập vào website này, <b>không phải</b> đăng nhập Account Vault.<br>
        Giao diện Account Vault nằm trong <b>extension</b>: bấm icon Account Vault trên thanh công cụ Chrome.</p>
      <form method="post" action="/login">
        <input name="user" placeholder="Tên đăng nhập" style="display:block;margin:8px;width:240px">
        <input name="pass" type="password" placeholder="Mật khẩu" style="display:block;margin:8px;width:240px">
        <button>Đăng nhập</button>
      </form>`);
  })
  .listen(5500, () => console.log('Demo site: http://localhost:5500'));
