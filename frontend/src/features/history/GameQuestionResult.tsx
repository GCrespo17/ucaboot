import type { GameQuestionBar, GameQuestionOption } from "../../model/history/gamePresentation";
import answerStyles from "../../ui/Answer.module.css";
import { ANSWER_NAMES, SHAPES } from "../../ui/answers";
import { RevealChart } from "../../ui/game/RevealChart";
import styles from "./History.module.css";

type QuestionOption = GameQuestionOption & { countLabel: string };

type PresentedQuestion = {
  number: number;
  text: string;
  presented: true;
  bars: GameQuestionBar[];
  noAnswer: string;
  options: QuestionOption[];
};

type NotPresentedQuestion = {
  number: number;
  text: string;
  presented: false;
};

type GameQuestionResultProps = {
  question: PresentedQuestion | NotPresentedQuestion;
};

// HU-9.2: distribución guardada por pregunta. Una no presentada no se dibuja como si tuviera ceros.
export function GameQuestionResult({ question }: GameQuestionResultProps) {
  return (
    <li className={styles.questionCard}>
      <header className={styles.questionHeader}>
        <h3 className={styles.questionTitle}>
          <span className={styles.questionNumber}>{question.number}.</span> {question.text}
        </h3>
        {!question.presented && <span className={styles.notPresented}>No presentada</span>}
      </header>

      {question.presented ? (
        <>
          <RevealChart bars={question.bars} noAnswerLabel={question.noAnswer} compact />
          <ul className={styles.optionList}>
            {question.options.map((option) => (
              <li key={option.answer} className={styles.option}>
                <span
                  className={`${styles.optionShape} ${answerStyles[`answer${option.answer}`]}`}
                  aria-hidden="true"
                >
                  {SHAPES[option.answer]}
                </span>
                <span className={styles.optionName}>{ANSWER_NAMES[option.answer]}</span>
                <span className={styles.optionText}>{option.text}</span>
                {option.isCorrect && <span className={styles.correct}>✓ Correcta</span>}
                <span className={styles.optionCount}>{option.countLabel}</span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className={styles.muted}>No se alcanzó a proyectar; no hay distribución de respuestas.</p>
      )}
    </li>
  );
}
