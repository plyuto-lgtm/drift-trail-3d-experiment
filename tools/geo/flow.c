// Where the water runs: flow accumulation on the height map (2048 x 2048, 4 m, torus). usage: flow height.f32 out.f32   out: log2 of the catchment in cells
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#define N 2048
#define NN (N * N)
static float h[NN], f[NN], a[NN]; static unsigned char done[NN]; static int ord[NN]; typedef struct { float k; int i; } E; static E *q; static int nq;
static void push(float k, int i) { int c = nq++; while (c && q[(c - 1) / 2].k > k) { q[c] = q[(c - 1) / 2]; c = (c - 1) / 2; } q[c].k = k; q[c].i = i; }
static E pop(void) { E t = q[0], l = q[--nq]; int c = 0; for (;;) { int d = 2 * c + 1; if (d >= nq) break; if (d + 1 < nq && q[d + 1].k < q[d].k) d++; if (q[d].k >= l.k) break; q[c] = q[d]; c = d; } q[c] = l; return t; }
int main(int c, char **v) { FILE *F = fopen(v[1], "rb"); fread(h, 4, NN, F); fclose(F); q = malloc(sizeof(E) * (NN + 9)); const int dx[8] = {1, 1, 0, -1, -1, -1, 0, 1}, dy[8] = {0, 1, 1, 1, 0, -1, -1, -1}; int n = 0; // water leaves into the lake
  for (int i = 0; i < NN; i++) if (h[i] < 11.2f) { done[i] = 1; f[i] = h[i]; push(h[i], i); } if (!nq) { int m = 0; for (int i = 0; i < NN; i++) if (h[i] < h[m]) m = i; done[m] = 1; f[m] = h[m]; push(h[m], m); }
  while (nq) { E e = pop(); ord[n++] = e.i; int x = e.i % N, y = e.i / N; for (int k = 0; k < 8; k++) { int j = ((y + dy[k]) & (N - 1)) * N + ((x + dx[k]) & (N - 1)); if (done[j]) continue; done[j] = 1; f[j] = h[j] > e.k + 2e-4f ? h[j] : e.k + 2e-4f; push(f[j], j); } }
  for (int i = 0; i < NN; i++) a[i] = 1; for (int o = n - 1; o >= 0; o--) { int i = ord[o], x = i % N, y = i / N; float w[8], s = 0; for (int k = 0; k < 8; k++) { int j = ((y + dy[k]) & (N - 1)) * N + ((x + dx[k]) & (N - 1)); float d = (f[i] - f[j]) / (k & 1 ? 1.4142f : 1); w[k] = d > 0 ? powf(d, 3.f) * (k & 1 ? .7f : 1) : 0; s += w[k]; } if (s <= 0) continue; for (int k = 0; k < 8; k++) if (w[k] > 0) a[((y + dy[k]) & (N - 1)) * N + ((x + dx[k]) & (N - 1))] += a[i] * w[k] / s; }
  for (int i = 0; i < NN; i++) a[i] = log2f(a[i]); F = fopen(v[2], "wb"); fwrite(a, 4, NN, F); fclose(F); return 0; }
