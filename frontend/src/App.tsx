import { Credits } from './pages/Credits'
import { EditorPage } from './pages/EditorPage'
import { ProjectList } from './pages/ProjectList'
import { useRoute } from './router'

export default function App() {
  const route = useRoute()
  switch (route.page) {
    case 'project':
      return <EditorPage key={route.projectId} projectId={route.projectId} />
    case 'credits':
      return <Credits />
    case 'projects':
      return <ProjectList />
  }
}
