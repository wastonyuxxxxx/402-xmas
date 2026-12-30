// Hosts and guests must produce cards that fit the same LCD.
export function profileError(name,avatar) {
  if (typeof name!=='string'||!name.trim()) return {code:'NAME',message:'请输入昵称。'};
  const chars=typeof Intl.Segmenter==='function'
    ?new Intl.Segmenter('zh',{granularity:'grapheme'}).segment(name.trim()):name.trim();
  if (Array.from(chars).length>10) return {code:'NAME',message:'昵称最多 10 个字。'};
  // 48 × 48 RGB samples encode to 9,216 base64 characters.
  if (typeof avatar!=='string'||!(/^(?:p[1-8]|rgb:[A-Za-z0-9+/]{9216})$/.test(avatar))) {
    return {code:'AVATAR',message:'请重新选择头像。'};
  }
  return null;
}
