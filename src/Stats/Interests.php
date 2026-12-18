<?php
namespace WConvert\Stats;

defined('ABSPATH') || exit;

/** Retained submitted interest choices; never a source for historical conversion totals. */
final class Interests
{
    /** @param list<array<string, string|null>> $rows
     * @return array{answered: int, choices: list<array{label: string, count: int}>, questions: list<array{question: string, multiple: bool, answered: int, choices: list<array{label: string, count: int}>}>} */
    public static function summarize(array $rows): array
    {
        $choices = [];
        $answered = 0;
        $questions = [];
        foreach ($rows as $row) {
            $data = json_decode($row['fields'] ?? '{}', true);
            $data = is_array($data) ? $data : [];
            $seen = [];
            foreach (\WConvert\Lead\Lead::derivedQuestionAnswers($data) as $answer) {
                if (!in_array($answer['type'] ?? '', ['single', 'multi'], true)
                    || !is_string($answer['id'] ?? null) || !is_string($answer['question'] ?? null)
                    || !is_array($answer['values'] ?? null) || !is_array($answer['labels'] ?? null) || $answer['labels'] === []) continue;
                $question = hash('sha256', $answer['id'] . "\0" . $answer['question'] . "\0" . $answer['type']);
                if (isset($seen[$question])) continue;
                $seen[$question] = true;
                $questions[$question] ??= ['question' => $answer['question'], 'multiple' => $answer['type'] === 'multi', 'answered' => 0, 'choices' => []];
                $questions[$question]['answered']++;
                foreach ($answer['labels'] as $i => $label) {
                    $value = $answer['values'][$i] ?? null;
                    if (!is_string($label) || !is_string($value)) continue;
                    $key = hash('sha256', $value . "\0" . $label);
                    $questions[$question]['choices'][$key] ??= ['label' => $label, 'count' => 0];
                    $questions[$question]['choices'][$key]['count']++;
                }
            }
            $answers = \WConvert\Lead\Lead::derivedAnswers($data);
            $value = $answers['interest'] ?? null;
            $label = $answers['interest_label'] ?? null;
            if (!is_string($value) || $value === '' || !is_string($label) || $label === '') continue;
            $key = hash('sha256', $value . "\0" . $label);
            $choices[$key] ??= ['label' => $label, 'count' => 0];
            $choices[$key]['count']++;
            $answered++;
        }
        usort($choices, static fn (array $a, array $b): int => $b['count'] <=> $a['count']);
        $sortedQuestions = [];
        foreach ($questions as $question) {
            $questionChoices = array_values($question['choices']);
            usort($questionChoices, static fn (array $a, array $b): int => $b['count'] <=> $a['count']);
            $question['choices'] = $questionChoices;
            $sortedQuestions[] = $question;
        }
        return ['answered' => $answered, 'choices' => $choices, 'questions' => $sortedQuestions];
    }
}
