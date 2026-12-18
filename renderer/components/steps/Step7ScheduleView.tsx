import React from 'react';
import type { ExamEvent, Schedule, SubjectConfig } from '../../../shared/types';
import { ScheduleSettingsView } from '../ScheduleSettingsView';
import type { ClassStatRow } from './Step5ClassesView';

interface Step7ScheduleViewProps {
  event: ExamEvent;
  schedules: Schedule[];
  subjectConfigs: SubjectConfig[];
  classes: ClassStatRow[];
  onRefresh: () => Promise<void>;
  onNextStep: () => void;
}

export const Step7ScheduleView: React.FC<Step7ScheduleViewProps> = ({
  event,
  schedules,
  subjectConfigs,
  classes,
  onRefresh,
  onNextStep,
}) => {
  return (
    <ScheduleSettingsView
      event={event}
      schedules={schedules}
      subjectConfigs={subjectConfigs}
      classes={classes}
      onRefresh={onRefresh}
      embeddedInWizard
      onNextStep={onNextStep}
    />
  );
};
