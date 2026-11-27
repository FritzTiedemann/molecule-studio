import React from 'react';
import { label } from './app-language';
export class PanelBoundary extends React.Component<
  { children: React.ReactNode; onClose: () => void; drawing?: boolean },
  { error: string }
> {
  state = { error: '' };
  static getDerivedStateFromError(error: any) {
    return {
      error: error?.message || label('Die Ansicht konnte nicht geöffnet werden.', 'The view could not be opened.'),
    };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="panel-error" role="alert">
        <h2>{label('Diese Ansicht konnte nicht dargestellt werden', 'This view could not be displayed')}</h2>
        <p>{label('Die Zeichnung bleibt erhalten.', 'Your drawing is kept.')}</p>
        <button onClick={this.props.onClose}>
          {this.props.drawing
            ? label('Zeichnung erneut laden', 'Reload drawing')
            : label('Zur Zeichenfläche zurück', 'Back to drawing')}
        </button>
        <details>
          <summary>{label('Fehlerdetails', 'Error details')}</summary>
          <p>{this.state.error}</p>
        </details>
      </div>
    );
  }
}
