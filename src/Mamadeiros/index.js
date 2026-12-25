import { useState } from "react";
import boletim from "../mamadeiras_fc_2026.json";

const LABELS = {
  whatsapp: "WhatsApp",
  presencial: "Presencial",
  entrega: "Entrega",
};

// As fotos ficam em public/mamadeiros/. No json, "foto" pode ser só o nome
// do arquivo (ex: "ruliana.jpg") ou uma URL completa.
const getFotoUrl = (foto) => {
  if (!foto) return null;
  if (/^(https?:|data:|\/)/.test(foto)) return foto;
  return `${process.env.PUBLIC_URL}/mamadeiros/${foto}`;
};

const getIniciais = (nome) =>
  nome
    .replace(/\(.*\)/, "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();

const formatNota = (n) =>
  n === null || n === undefined
    ? "—"
    : Number(n).toLocaleString("pt-BR", {
      minimumFractionDigits: Number.isInteger(n) ? 0 : 1,
      maximumFractionDigits: 2,
    });

const getTom = (media) => {
  if (media === null || media === undefined) return "neutro";
  if (media >= 8.5) return "otimo";
  if (media >= 6.5) return "bom";
  if (media >= 4) return "regular";
  return "ruim";
};

// Posição na classificação: empates dividem a mesma posição,
// e quem não tem média não entra no ranking.
const comPosicao = (alunos) => {
  const ordenados = [...alunos].sort((a, b) => {
    // sem nota fica entre os aprovados e os eliminados (média 0)
    const pa = a.media ?? 0.5;
    const pb = b.media ?? 0.5;
    return pb - pa || a.id - b.id;
  });
  let ultimaMedia = null;
  let ultimaPosicao = 0;
  let contador = 0;
  return ordenados.map((aluno) => {
    if (aluno.media === null) return { ...aluno, posicao: null };
    contador += 1;
    if (aluno.media !== ultimaMedia) {
      ultimaPosicao = contador;
      ultimaMedia = aluno.media;
    }
    return { ...aluno, posicao: ultimaPosicao };
  });
};

const Foto = ({ aluno }) => {
  const [erro, setErro] = useState(false);
  const url = getFotoUrl(aluno.foto);
  return (
    <div className="foto">
      {url && !erro ? (
        <img src={url} alt={aluno.nome} onError={() => setErro(true)} />
      ) : (
        <span>{getIniciais(aluno.nome)}</span>
      )}
    </div>
  );
};

const Card = ({ aluno, aberto, onToggle }) => {
  const tom = getTom(aluno.media);
  return (
    <div
      className={`card tom-${tom} ${aberto ? "aberto" : ""}`}
      onClick={onToggle}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onToggle()}
    >
      <div className="card-inner">
        <div className="face frente">
          <div className="posicao">
            {aluno.posicao ? `${aluno.posicao}º` : "—"}
          </div>
          <Foto aluno={aluno} />
          <div className="nome">{aluno.nome}</div>
          <div className="media">{formatNota(aluno.media)}</div>
          <div className="situacao">{aluno.situacao}</div>
          {aluno.mencao_honrosa && (
            <div className="mencao">★ {aluno.mencao_honrosa}</div>
          )}
        </div>

        <div className="face verso">
          <div className="nome">{aluno.nome}</div>
          <div className="notas">
            {boletim.criterios.map((c) => {
              const nota = aluno.notas?.[c];
              const qualitativa = aluno.avaliacao_qualitativa?.[c];
              return (
                <div className="nota" key={c}>
                  <div className="nota-header">
                    <span>{LABELS[c] || c}</span>
                    <strong>
                      {nota === null && qualitativa
                        ? qualitativa
                        : formatNota(nota)}
                    </strong>
                  </div>
                  <div className="barra">
                    <div
                      className={`preenchimento tom-${getTom(nota)}`}
                      style={{
                        width: `${((nota ?? 0) / boletim.escala_notas.max) * 100}%`,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="media-verso">
            Média <strong>{formatNota(aluno.media)}</strong>
          </div>
          <p className="parecer">{aluno.parecer}</p>
        </div>
      </div>
    </div>
  );
};

// Quantos cards podem ficar virados ao mesmo tempo. Ao virar mais um,
// o que foi virado há mais tempo desvira.
const MAX_ABERTOS = 2;

export default function Mamadeiros() {
  const [abertos, setAbertos] = useState([]);
  const alunos = comPosicao(boletim.alunos);
  const { balanco } = boletim;

  return (
    <div className="mamadeiros">
      <header>
        <p className="ano">Boletim {boletim.ano_letivo}</p>
        <h1>{boletim.instituicao}</h1>
        <p className="disclaimer">
          Todas as notas foram dadas seguindo o pensamento "acho que ta bom né", sem nenhuma pesquisa e base.
        </p>
        <div className="balanco">
          <span>
            <strong>{balanco.aprovados}</strong> aprovados
          </span>
          <span>
            <strong>{balanco.recem_matriculados}</strong> recém-matriculados
          </span>
          <span>
            <strong>{balanco.em_analise}</strong> em análise
          </span>
          <span>
            <strong>{balanco.eliminados}</strong> eliminados
          </span>
        </div>
      </header>

      <div className="grid">
        {alunos.map((aluno) => (
          <Card
            key={aluno.id}
            aluno={aluno}
            aberto={abertos.includes(aluno.id)}
            onToggle={() =>
              setAbertos((atual) =>
                atual.includes(aluno.id)
                  ? atual.filter((id) => id !== aluno.id)
                  : [...atual, aluno.id].slice(-MAX_ABERTOS)
              )
            }
          />
        ))}
      </div>

      <ul className="observacoes">
        {boletim.observacoes.map((o) => (
          <li key={o}>{o}</li>
        ))}
      </ul>
    </div>
  );
}
