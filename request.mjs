const LIMIT = 4096;

export async function readJson(request, allowed) {
  if (!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json') &&
      request.headers.has('Content-Type')) {
    const legacy = request.headers.get('Content-Type').split(';')[0];
    if (legacy !== 'text/plain') throw Object.assign(new Error('请求类型错误'), {status:415});
  }
  const reader = request.body?.getReader();
  const decoder = new TextDecoder('utf-8',{fatal:true});
  let bytes = 0;
  let text = '';
  if (!reader) throw new SyntaxError('缺少请求正文');
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > LIMIT) {
        await reader.cancel();
        throw Object.assign(new Error('请求过大'), {status:413});
      }
      text += decoder.decode(value,{stream:true});
    }
    const body = JSON.parse(text + decoder.decode());
    if (!body || Array.isArray(body) || typeof body !== 'object' ||
      Object.keys(body).some(key => !allowed.includes(key))) throw new SyntaxError('请求字段不受支持');
    return body;
  } finally {reader.releaseLock();}
}
