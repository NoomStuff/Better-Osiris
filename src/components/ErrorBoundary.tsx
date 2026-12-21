import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "./Button";
import { ErrorLog, WeekOverlayState } from "./LoadingState";

interface ErrorBoundaryProps {
   children: ReactNode;
   variant?: "fatal" | "view";
}

interface ErrorBoundaryState {
   errorMessage: string | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
   override state: ErrorBoundaryState = { errorMessage: null };

   static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
      return { errorMessage: error instanceof Error ? error.message : "Unknown rendering error." };
   }

   override componentDidCatch(error: unknown, errorInfo: ErrorInfo) {
      console.error(error, errorInfo.componentStack);
   }

   override render() {
      if (!this.state.errorMessage) {
         return this.props.children;
      }

      const isView = this.props.variant === "view";
      return (
         <WeekOverlayState
            title="Whoops"
            detail={isView ? "Your timetable crashed." : "The page crashed."}
            icon="fa-solid fa-triangle-exclamation"
            role="alert"
         >
            {isView ? (
               <Button onClick={() => this.setState({ errorMessage: null })}>Try again</Button>
            ) : (
               <Button onClick={() => window.location.reload()}>Reload</Button>
            )}
            <ErrorLog>{this.state.errorMessage}</ErrorLog>
         </WeekOverlayState>
      );
   }
}
