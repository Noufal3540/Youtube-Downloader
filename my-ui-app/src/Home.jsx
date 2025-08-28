import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { useNavigate } from "react-router-dom"


export default function Home() {

    const navigate = useNavigate()
  return (
    <div className="flex items-center justify-center min-h-screen bg-gray-100">
      <Card className="w-full max-w-md p-6 text-center shadow-lg">
        <CardHeader>
          <CardTitle className="text-2xl font-bold">
            Welcome to My App
          </CardTitle>
        </CardHeader>

        <CardContent className="space-y-4">
          <p className="text-gray-600">
            This is your homepage. You can navigate to register or explore more features.
          </p>

          <div className="flex flex-col gap-2">
            <Button className="w-full">Get Started</Button>
            <Button variant="outline" className="w-full" onClick={() => navigate("/register")}>
              Register
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
