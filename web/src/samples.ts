export const SAMPLES: Record<'zpl' | 'ppla' | 'pplb', string> = {
  zpl: `^XA
^CI28
^PW812
^LL406
^FO20,20^GB772,366,3^FS
^FO40,40^A0N,40,40^FDRótulo de teste - ZPL^FS
^FO40,95^ADN,18,10^FDLote: 12345   Validade: 12/2027^FS
^BY2,3,80^FO40,140^BCN,80,Y,N,N^FD7891234567895^FS
^FO560,60^BQN,2,5^FDQA,https://exemplo.com.br/rotulo^FS
^FO40,290^A0N,28,28^FB520,2,0,L^FDTexto em bloco que quebra em duas linhas se for longo^FS
^XZ`,
  ppla: `<STX>L
D11
H14
1911A1001500020Rótulo de teste - PPLA
121100001100020Lote: 12345
1E1104000020020123456789012
1X1100000010005B380180003003
Q0001
E`,
  pplb: `N
q812
Q406,24
I8,1,001
A30,20,0,4,1,1,N,"Rótulo de teste - PPLB"
A30,60,0,2,1,1,N,"Lote: 12345   Validade: 12/2027"
B30,100,0,1,2,6,80,B,"7891234567895"
b560,40,Q,s5,eM,"https://exemplo.com.br/rotulo"
X20,10,3,792,390
P1`,
};
